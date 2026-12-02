import { date, integer, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns, instant } from '../../../database/columns.js';

const base = () => ({
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  visitId: uuid('visit_id').notNull(),
});

export const clockEventsTable = pgTable('clock_events', {
  ...base(),
  caregiverId: uuid('caregiver_id').notNull(),
  type: varchar('type', { length: 5 }).$type<'in' | 'out'>().notNull(),
  occurredAt: instant('occurred_at').notNull(),
  scheduledDate: date('scheduled_date', { mode: 'string' }).notNull(),
  scheduledStartMinute: integer('scheduled_start_minute').notNull(),
  scheduledEndMinute: integer('scheduled_end_minute').notNull(),
  ...auditColumns(),
});

export const visitNotesTable = pgTable('visit_notes', {
  ...base(),
  caregiverId: uuid('caregiver_id'),
  body: text('body').notNull(),
  ...auditColumns(),
});
