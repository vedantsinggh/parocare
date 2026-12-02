import type { DatabaseContext } from '../../database/transaction.js';
import type { AuditLog } from '../../shared/audit/audit-log.js';
import type { Clock } from '../../shared/clock/clock.js';
import type { IdGenerator } from '../../shared/ids/id-generator.js';
import type { Logger } from '../../shared/logging/logger.js';
import type { Mailer } from '../../shared/mail/mailer.js';
import type { StaffDirectory } from '../../shared/notifications/ports.js';
import type { Outbox } from '../../shared/outbox/outbox.js';
import type { OutboxHandler, OutboxHandlers } from '../../shared/outbox/outbox-worker.js';
import { DeliverySender, type ReplyTo } from './application/delivery-sender.js';
import { DELIVERY_REQUESTED, Dispatcher } from './application/dispatcher.js';
import { InboxService } from './application/inbox-service.js';
import {
  DrizzleDeliveryRepository,
  DrizzleNotificationRepository,
} from './infrastructure/drizzle-repositories.js';

export function createNotificationsModule(deps: {
  database: DatabaseContext;
  outbox: Outbox;
  mailer: Mailer;
  replyTo: ReplyTo;
  webAppUrl: string;
  /** Looked up when used, because identity is built after this module. */
  directory: () => StaffDirectory;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
  audit: AuditLog;
}) {
  const { database, clock, directory } = deps;
  const notifications = new DrizzleNotificationRepository(database);
  const deliveries = new DrizzleDeliveryRepository(database);
  const dispatcher = new Dispatcher(
    notifications,
    deliveries,
    deps.outbox,
    clock,
    deps.ids,
    database,
  );
  const sender = new DeliverySender(
    deliveries,
    notifications,
    dispatcher,
    directory,
    deps.mailer,
    deps.replyTo,
    deps.webAppUrl,
    clock,
    database,
    deps.logger,
  );
  const outboxHandlers: OutboxHandlers = new Map<string, readonly OutboxHandler[]>([
    [DELIVERY_REQUESTED, [(event) => sender.send(String(event.payload.deliveryId))]],
  ]);
  return {
    dispatcher,
    sender,
    inbox: new InboxService(
      notifications,
      deliveries,
      dispatcher,
      directory,
      clock,
      database,
      deps.audit,
    ),
    outboxHandlers,
  };
}

export type NotificationsModule = ReturnType<typeof createNotificationsModule>;
