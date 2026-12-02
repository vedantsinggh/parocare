import type { AuditLog } from '../../../shared/audit/audit-log.js';
import { hasPermission, Permission } from '../../../shared/auth/permissions.js';
import type { Clock } from '../../../shared/clock/clock.js';
import {
  AuthorizationError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { StaffDirectory } from '../../../shared/notifications/ports.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import type { Delivery } from '../domain/delivery.js';
import type {
  DeliveryRepository,
  Notification,
  NotificationRepository,
  PageQuery,
} from '../domain/repositories.js';
import type { Dispatcher } from './dispatcher.js';

export type NotificationView = {
  id: string;
  category: Notification['category'];
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  readAt: string | null;
};

export type FollowUpView = {
  id: string;
  kind: string;
  recipientName: string;
  recipientEmail: string;
  attempts: number;
  lastAttemptAt: string;
};

function viewOf(item: Notification): NotificationView {
  return {
    id: item.id,
    category: item.category,
    title: item.title,
    body: item.body,
    link: item.link,
    createdAt: item.createdAt.toISOString(),
    readAt: item.readAt?.toISOString() ?? null,
  };
}

/** A person's own inbox, and the office list of people email has not reached. */
export class InboxService {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly deliveries: DeliveryRepository,
    private readonly dispatcher: Dispatcher,
    private readonly directory: () => StaffDirectory,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLog,
  ) {}

  async list(actor: ActorContext, query: PageQuery & { unreadOnly: boolean }) {
    this.authorize(actor, Permission.notifications.inbox.read);
    const result = await this.notifications.list(this.owner(actor), query);
    return { items: result.items.map(viewOf), totalItems: result.totalItems };
  }

  async unreadCount(actor: ActorContext): Promise<number> {
    this.authorize(actor, Permission.notifications.inbox.read);
    return this.notifications.countUnread(this.owner(actor));
  }

  async markRead(actor: ActorContext, id: string): Promise<void> {
    this.authorize(actor, Permission.notifications.inbox.update);
    if (!(await this.notifications.markRead(this.owner(actor), id, this.clock.now()))) {
      throw new NotFoundError('Notification', id);
    }
  }

  async markAllRead(actor: ActorContext): Promise<void> {
    this.authorize(actor, Permission.notifications.inbox.update);
    await this.notifications.markAllRead(this.owner(actor), this.clock.now());
  }

  async followUps(
    actor: ActorContext,
    query: PageQuery,
  ): Promise<{ items: FollowUpView[]; totalItems: number }> {
    this.authorize(actor, Permission.notifications.deliveries.read);
    const result = await this.deliveries.listFollowUps(actor.tenantId, query);
    const contacts = await this.directory().contacts(
      actor.tenantId,
      result.items.map((item) => item.userId),
    );
    const byId = new Map(contacts.map((contact) => [contact.id, contact]));
    return {
      totalItems: result.totalItems,
      items: result.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        recipientName: byId.get(item.userId)?.name ?? '',
        recipientEmail: byId.get(item.userId)?.email ?? '',
        attempts: item.attempts,
        lastAttemptAt: item.updatedAt.toISOString(),
      })),
    };
  }

  /** Someone reached the person another way. */
  async resolve(actor: ActorContext, id: string, note: string): Promise<void> {
    await this.handle(actor, id, 'notifications.delivery.followedUp', (delivery, now) =>
      this.deliveries.save({
        ...delivery,
        needsFollowUp: false,
        followedUpAt: now,
        followedUpBy: actor.actorId,
        followUpNote: note.trim() || null,
        updatedAt: now,
      }),
    );
  }

  /** Starts a fresh round of attempts, for example after fixing an address or provider. */
  async retry(actor: ActorContext, id: string): Promise<void> {
    await this.handle(actor, id, 'notifications.delivery.retried', async (delivery, now) => {
      await this.deliveries.save({
        ...delivery,
        status: 'pending',
        attempts: 0,
        needsFollowUp: false,
        updatedAt: now,
      });
      await this.dispatcher.schedule(delivery.tenantId, delivery.id);
    });
  }

  private async handle(
    actor: ActorContext,
    id: string,
    action: string,
    apply: (delivery: Delivery, now: Date) => Promise<void>,
  ): Promise<void> {
    this.authorize(actor, Permission.notifications.deliveries.resolve);
    await this.unitOfWork.run(async () => {
      const delivery = await this.deliveries.findForUpdate(id);
      if (!delivery || delivery.tenantId !== actor.tenantId) {
        throw new NotFoundError('Delivery', id);
      }
      if (!delivery.needsFollowUp) {
        throw new ValidationError('This delivery no longer needs follow-up');
      }
      const now = this.clock.now();
      await apply(delivery, now);
      await this.audit.record({
        tenantId: actor.tenantId,
        actorId: actor.actorId,
        action,
        entityType: 'emailDelivery',
        entityId: id,
        requestId: actor.requestId,
        occurredAt: now,
      });
    });
  }

  private owner(actor: ActorContext) {
    return { tenantId: actor.tenantId, userId: actor.actorId };
  }

  private authorize(actor: ActorContext, permission: string): void {
    if (!hasPermission(actor.permissions, permission)) {
      throw new AuthorizationError(permission);
    }
  }
}
