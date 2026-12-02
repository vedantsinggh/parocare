import { integer, jsonb, pgTable, primaryKey, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { instant } from './columns.js';

export const auditLogTable = pgTable('audit_log', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  action: varchar('action', { length: 100 }).notNull(),
  entityType: varchar('entity_type', { length: 100 }).notNull(),
  entityId: uuid('entity_id').notNull(),
  requestId: varchar('request_id', { length: 100 }).notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull(),
  occurredAt: instant('occurred_at').notNull(),
});

export const outboxEventsTable = pgTable('outbox_events', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  type: varchar('type', { length: 100 }).notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  occurredAt: instant('occurred_at').notNull(),
  availableAt: instant('available_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  processedAt: instant('processed_at'),
  failedAt: instant('failed_at'),
  lastError: text('last_error'),
});

export const idempotencyKeysTable = pgTable(
  'idempotency_keys',
  {
    tenantId: uuid('tenant_id').notNull(),
    actorId: uuid('actor_id').notNull(),
    key: varchar('key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    statusCode: integer('status_code'),
    responseBody: jsonb('response_body'),
    createdAt: instant('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.actorId, table.key] })],
);
