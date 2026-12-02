import { boolean, integer, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { instant } from '../../../database/columns.js';
import type { NotificationCategory } from '../../../shared/notifications/ports.js';
import type { DeliveryStatus } from '../domain/delivery.js';

export const notificationsTable = pgTable('notifications', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  category: varchar('category', { length: 30 }).$type<NotificationCategory>().notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  body: varchar('body', { length: 1000 }).notNull(),
  link: varchar('link', { length: 300 }),
  createdAt: instant('created_at').notNull(),
  readAt: instant('read_at'),
});

export const emailDeliveriesTable = pgTable('email_deliveries', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  kind: varchar('kind', { length: 60 }).notNull(),
  notificationId: uuid('notification_id'),
  status: varchar('status', { length: 20 }).$type<DeliveryStatus>().notNull(),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  needsFollowUp: boolean('needs_follow_up').notNull().default(false),
  followedUpAt: instant('followed_up_at'),
  followedUpBy: uuid('followed_up_by'),
  followUpNote: varchar('follow_up_note', { length: 500 }),
  createdAt: instant('created_at').notNull(),
  updatedAt: instant('updated_at').notNull(),
});
