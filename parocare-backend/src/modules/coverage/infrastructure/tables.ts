import { pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns, instant } from '../../../database/columns.js';
import type { Offer } from '../domain/coverage.js';

const base = () => ({
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  visitId: uuid('visit_id').notNull(),
  caregiverId: uuid('caregiver_id').notNull(),
});

export const callOffsTable = pgTable('call_offs', {
  ...base(),
  reason: varchar('reason', { length: 500 }).notNull(),
  ...auditColumns(),
});

export const offersTable = pgTable('visit_offers', {
  ...base(),
  message: varchar('message', { length: 500 }),
  deadlineAt: instant('deadline_at').notNull(),
  status: varchar('status', { length: 20 }).$type<Offer['status']>().notNull(),
  respondedAt: instant('responded_at'),
  closedReason: varchar('closed_reason', { length: 200 }),
  ...auditColumns(),
});
