import type { Clock } from '../../../shared/clock/clock.js';
import type { IdGenerator } from '../../../shared/ids/id-generator.js';
import type { Outbox } from '../../../shared/outbox/outbox.js';
import type {
  EmailDispatch,
  EmailRequest,
  NotificationRequest,
  Notifier,
} from '../../../shared/notifications/ports.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import { newDelivery } from '../domain/delivery.js';
import type { DeliveryRepository, NotificationRepository } from '../domain/repositories.js';

export const DELIVERY_REQUESTED = 'notifications.delivery.requested';
export const NOTIFICATION_EMAIL = 'notifications.notification';

/** Records notifications and queues email. Sending happens later, from the outbox. */
export class Dispatcher implements Notifier, EmailDispatch {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly deliveries: DeliveryRepository,
    private readonly outbox: Outbox,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  notify(request: NotificationRequest): Promise<void> {
    const { userIds, email, link, ...content } = request;
    return this.unitOfWork.run(async () => {
      for (const userId of new Set(userIds)) {
        const id = this.ids.uuid();
        await this.notifications.insert({
          ...content,
          id,
          userId,
          link: link ?? null,
          createdAt: this.clock.now(),
          readAt: null,
        });
        if (email) {
          await this.queue({ tenantId: request.tenantId, userId, kind: NOTIFICATION_EMAIL }, id);
        }
      }
    });
  }

  requestEmail(request: EmailRequest): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.deliveries.cancelPending(request.userId, request.kind, this.clock.now());
      await this.queue(request, null);
    });
  }

  /** Queues the sending of a stored delivery, now or after a wait. */
  schedule(tenantId: string, deliveryId: string, delayMs = 0): Promise<void> {
    return this.outbox.publish({
      tenantId,
      type: DELIVERY_REQUESTED,
      payload: { deliveryId },
      occurredAt: new Date(this.clock.now().getTime() + delayMs),
    });
  }

  private async queue(request: EmailRequest, notificationId: string | null): Promise<void> {
    const delivery = newDelivery(
      { ...request, id: this.ids.uuid(), notificationId },
      this.clock.now(),
    );
    await this.deliveries.insert(delivery);
    await this.schedule(request.tenantId, delivery.id);
  }
}
