import { boolean, date, integer, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns, instant } from '../../../database/columns.js';
import type { FindingCode } from '../../../shared/eligibility/policy.js';
import type { Visit } from '../domain/visit.js';

const day = (name: string) => date(name, { mode: 'string' });
const terms = () => ({
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  clientId: uuid('client_id').notNull(),
  locationId: uuid('location_id').notNull(),
  caregiverId: uuid('caregiver_id'),
  startMinute: integer('start_minute').notNull(),
  endMinute: integer('end_minute').notNull(),
  service: varchar('service', { length: 200 }),
  instructions: text('instructions'),
});

export const visitSeriesTable = pgTable('visit_series', {
  ...terms(),
  weekdays: integer('weekdays').array().notNull(),
  startsOn: day('starts_on').notNull(),
  endsOn: day('ends_on'),
  generatedThrough: day('generated_through'),
  ...auditColumns(),
});

export const visitsTable = pgTable('visits', {
  ...terms(),
  seriesId: uuid('series_id'),
  seriesDate: day('series_date'),
  isException: boolean('is_exception').notNull(),
  date: day('date').notNull(),
  status: varchar('status', { length: 20 }).$type<Visit['status']>().notNull(),
  assignedAs: varchar('assigned_as', { length: 20 }).$type<Visit['assignedAs']>(),
  overrideCodes: text('override_codes').array().$type<FindingCode[]>().notNull(),
  overrideReason: varchar('override_reason', { length: 500 }),
  overrideBy: uuid('override_by'),
  publishedAt: instant('published_at'),
  escalatedAt: instant('escalated_at'),
  cancelReason: varchar('cancel_reason', { length: 500 }),
  ...auditColumns(),
});
