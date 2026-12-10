import { bigint, date, integer, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns, instant } from '../../../database/columns.js';
import type { Line, Period } from '../domain/period.js';

const day = (name: string) => date(name, { mode: 'string' });

export const timesheetPeriodsTable = pgTable('timesheet_periods', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  startsOn: day('starts_on').notNull(),
  endsOn: day('ends_on').notNull(),
  status: varchar('status', { length: 20 }).$type<Period['status']>().notNull(),
  submittedAt: instant('submitted_at'),
  submittedBy: uuid('submitted_by'),
  approvedAt: instant('approved_at'),
  approvedBy: uuid('approved_by'),
  ...auditColumns(),
});

export const timesheetLinesTable = pgTable('timesheet_lines', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  periodId: uuid('period_id').notNull(),
  caregiverId: uuid('caregiver_id').notNull(),
  engagement: varchar('engagement', { length: 20 }).$type<Line['engagement']>().notNull(),
  visits: integer('visits').notNull(),
  scheduledMinutes: integer('scheduled_minutes').notNull(),
  actualMinutes: integer('actual_minutes').notNull(),
  payableMinutes: integer('payable_minutes').notNull(),
  payRateCents: integer('pay_rate_cents'),
  payCents: bigint('pay_cents', { mode: 'number' }),
  ...auditColumns(),
});
