import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { instant } from './columns.js';
import { operatorsTable } from '../modules/identity/infrastructure/tables.js';
import { agenciesTable } from './agencies.table.js';

export const supportSessionsTable = pgTable('support_sessions', {
  id: uuid('id').primaryKey(),
  operatorId: uuid('operator_id').notNull().references(() => operatorsTable.id),
  tenantId: uuid('tenant_id').notNull().references(() => agenciesTable.id),
  justification: varchar('justification', { length: 1000 }).notNull(),
  createdAt: instant('created_at').notNull(),
  expiresAt: instant('expires_at').notNull(),
  endedAt: instant('ended_at'),
  endedByOperatorId: uuid('ended_by_operator_id').references(() => operatorsTable.id),
  startRequestId: varchar('start_request_id', { length: 100 }).notNull(),
  endRequestId: varchar('end_request_id', { length: 100 }),
}, (table) => [
  index('support_sessions_operator_date_idx').on(table.operatorId, table.createdAt, table.id),
  index('support_sessions_tenant_date_idx').on(table.tenantId, table.createdAt, table.id),
  index('support_sessions_expiry_idx').on(table.expiresAt),
  index('support_sessions_operator_active_idx')
    .on(table.operatorId, table.expiresAt)
    .where(sql`${table.endedAt} is null`),
  check(
    'support_sessions_justification_nonblank',
    sql`${table.justification} ~ '[^[:space:]]'`,
  ),
  check('support_sessions_expiry_after_creation', sql`${table.expiresAt} > ${table.createdAt}`),
  check(
    'support_sessions_end_after_creation',
    sql`${table.endedAt} is null or ${table.endedAt} >= ${table.createdAt}`,
  ),
  check(
    'support_sessions_end_operator_consistency',
    sql`(${table.endedAt} is null and ${table.endedByOperatorId} is null) or (${table.endedAt} is not null and ${table.endedByOperatorId} is not null)`,
  ),
]);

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
