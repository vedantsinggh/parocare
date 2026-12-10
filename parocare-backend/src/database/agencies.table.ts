import { date, integer, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

import { instant } from './columns.js';

/** One row per tenant. Identity reads name and status; the agency module owns the settings. */
export const agenciesTable = pgTable('agencies', {
  id: uuid('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  status: varchar('status', { length: 20 }).$type<'active' | 'suspended'>().notNull(),
  timezone: varchar('timezone', { length: 64 }).notNull().default('America/Vancouver'),
  opsEmail: varchar('ops_email', { length: 320 }),
  offerDeadlineMinutes: integer('offer_deadline_minutes'),
  timesheetPeriod: varchar('timesheet_period', { length: 20 })
    .$type<'weekly' | 'biweekly' | 'semimonthly'>()
    .notNull()
    .default('biweekly'),
  timesheetAnchor: date('timesheet_anchor', { mode: 'string' }).notNull().default('2026-01-05'),
  visitToleranceMinutes: integer('visit_tolerance_minutes').notNull().default(15),
  createdAt: instant('created_at').notNull(),
  updatedAt: instant('updated_at').notNull(),
  updatedBy: uuid('updated_by'),
  version: integer('version').notNull().default(1),
});
