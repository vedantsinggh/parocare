import type { NotificationCategory } from '../../../shared/notifications/ports.js';
import type { Delivery } from './delivery.js';

export type Notification = {
  id: string;
  tenantId: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link: string | null;
  createdAt: Date;
  readAt: Date | null;
};

export type PageQuery = { page: number; pageSize: number };

export interface NotificationRepository {
  insert(notification: Notification): Promise<void>;
  findById(id: string): Promise<Notification | null>;
  list(
    owner: { tenantId: string; userId: string },
    query: PageQuery & { unreadOnly: boolean },
  ): Promise<{ items: Notification[]; totalItems: number }>;
  countUnread(owner: { tenantId: string; userId: string }): Promise<number>;
  /** False when the notification is not this person's. */
  markRead(owner: { tenantId: string; userId: string }, id: string, at: Date): Promise<boolean>;
  markAllRead(owner: { tenantId: string; userId: string }, at: Date): Promise<void>;
}

export interface DeliveryRepository {
  insert(delivery: Delivery): Promise<void>;
  save(delivery: Delivery): Promise<void>;
  /** Locks the row until the unit of work ends. */
  findForUpdate(id: string): Promise<Delivery | null>;
  /** Cancels unsent messages of a kind for a person, because a newer one replaces them. */
  cancelPending(userId: string, kind: string, at: Date): Promise<void>;
  /** A message got through, so earlier failures of its kind no longer need a call. */
  clearFollowUps(userId: string, kind: string, at: Date): Promise<void>;
  listFollowUps(
    tenantId: string,
    query: PageQuery,
  ): Promise<{ items: Delivery[]; totalItems: number }>;
}
