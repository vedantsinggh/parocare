import { Permission } from '../../../shared/auth/permissions.js';
import type { Clock } from '../../../shared/clock/clock.js';
import type { Logger } from '../../../shared/logging/logger.js';
import type { Mailer } from '../../../shared/mail/mailer.js';
import type { EmailComposer, StaffDirectory } from '../../../shared/notifications/ports.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import { failedAttempt, sent, type Delivery } from '../domain/delivery.js';
import type { DeliveryRepository, NotificationRepository } from '../domain/repositories.js';
import { NOTIFICATION_EMAIL, type Dispatcher } from './dispatcher.js';

export type ReplyTo = (tenantId: string) => Promise<string | null>;

/**
 * Sends one queued email and records what happened. A failed send is an outcome, not an
 * error: the delivery keeps its own retry schedule so its state is never rolled back.
 */
export class DeliverySender {
  private readonly composers = new Map<string, EmailComposer>();

  constructor(
    private readonly deliveries: DeliveryRepository,
    private readonly notifications: NotificationRepository,
    private readonly dispatcher: Dispatcher,
    private readonly directory: () => StaffDirectory,
    private readonly mailer: Mailer,
    private readonly replyTo: ReplyTo,
    private readonly webAppUrl: string,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    private readonly logger: Logger,
  ) {}

  register(kind: string, composer: EmailComposer): void {
    this.composers.set(kind, composer);
  }

  async send(deliveryId: string): Promise<void> {
    const delivery = await this.deliveries.findForUpdate(deliveryId);
    if (delivery?.status !== 'pending') {
      return;
    }
    try {
      // Nested, so a failed attempt leaves nothing behind, such as an unusable link.
      const delivered = await this.unitOfWork.run(() => this.attempt(delivery));
      const now = this.clock.now();
      if (!delivered) {
        await this.deliveries.save({ ...delivery, status: 'cancelled', updatedAt: now });
        return;
      }
      await this.deliveries.save(sent(delivery, now));
      await this.deliveries.clearFollowUps(delivery.userId, delivery.kind, now);
    } catch (error) {
      await this.recordFailure(delivery, error);
    }
  }

  private async attempt(delivery: Delivery): Promise<boolean> {
    const { tenantId, userId, kind } = delivery;
    const composer =
      kind === NOTIFICATION_EMAIL
        ? () => this.composeNotification(delivery)
        : this.composers.get(kind);
    if (!composer) {
      throw new Error(`No composer for ${kind}`);
    }
    const mail = await composer({ tenantId, userId, kind });
    if (!mail) {
      return false;
    }
    const replyTo = await this.replyTo(tenantId);
    await this.mailer.send({ ...mail, ...(replyTo ? { replyTo } : {}) });
    return true;
  }

  private async composeNotification(delivery: Delivery) {
    const notification = delivery.notificationId
      ? await this.notifications.findById(delivery.notificationId)
      : null;
    const [contact] = await this.directory().contacts(delivery.tenantId, [delivery.userId]);
    if (!notification || !contact?.isActive) {
      return null;
    }
    const link = notification.link
      ? `\n\n${this.webAppUrl.replace(/\/$/, '')}${notification.link}`
      : '';
    return { to: contact.email, subject: notification.title, text: `${notification.body}${link}` };
  }

  private async recordFailure(delivery: Delivery, error: unknown): Promise<void> {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const result = failedAttempt(delivery, message, this.clock.now());
    await this.deliveries.save(result.delivery);
    this.logger.error('email delivery failed', {
      deliveryId: delivery.id,
      attempts: result.delivery.attempts,
      final: result.retryInMs === null,
      error: result.delivery.lastError,
    });
    if (result.retryInMs !== null) {
      await this.dispatcher.schedule(delivery.tenantId, delivery.id, result.retryInMs);
      return;
    }
    await this.warnStaff(result.delivery);
  }

  /** In the app only: telling people by email that email fails would loop. */
  private async warnStaff(delivery: Delivery): Promise<void> {
    const directory = this.directory();
    const [contact] = await directory.contacts(delivery.tenantId, [delivery.userId]);
    await this.dispatcher.notify({
      tenantId: delivery.tenantId,
      userIds: await directory.holders(delivery.tenantId, Permission.notifications.deliveries.read),
      category: 'delivery',
      title: 'Email could not be delivered',
      body: `${contact?.name ?? 'Someone'} has not received an email. Please phone them.`,
      link: '/notifications',
      email: false,
    });
  }
}
