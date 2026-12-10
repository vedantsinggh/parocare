import { boolean, date, integer, jsonb, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns, instant } from '../../../database/columns.js';
import type {
  AvailabilityException,
  Caregiver,
  Engagement,
  TimeOff,
  WeeklySlot,
} from '../domain/caregiver.js';

const base = () => ({
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
});
const child = () => ({ ...base(), caregiverId: uuid('caregiver_id').notNull() });
const day = (name: string) => date(name, { mode: 'string' });

export const caregiversTable = pgTable('caregivers', {
  ...base(),
  name: varchar('name', { length: 200 }).notNull(),
  email: varchar('email', { length: 320 }),
  phone: varchar('phone', { length: 40 }),
  status: varchar('status', { length: 20 }).$type<Caregiver['status']>().notNull(),
  userId: uuid('user_id'),
  skills: text('skills').array().notNull(),
  preferredWeeklyMinutes: integer('preferred_weekly_minutes'),
  ...auditColumns(),
});

export const engagementsTable = pgTable('caregiver_engagements', {
  ...child(),
  type: varchar('type', { length: 20 }).$type<Engagement['type']>().notNull(),
  startsOn: day('starts_on').notNull(),
  endsOn: day('ends_on'),
  payRateCents: integer('pay_rate_cents'),
  ...auditColumns(),
});

export const credentialTypesTable = pgTable('credential_types', {
  ...base(),
  name: varchar('name', { length: 150 }).notNull(),
  mandatory: boolean('mandatory').notNull(),
  ...auditColumns(),
});

export const credentialsTable = pgTable('caregiver_credentials', {
  ...child(),
  credentialTypeId: uuid('credential_type_id').notNull(),
  reference: varchar('reference', { length: 200 }),
  issuedOn: day('issued_on'),
  expiresOn: day('expires_on'),
  ...auditColumns(),
});

export const availabilityTable = pgTable('caregiver_availability', {
  ...child(),
  weekly: jsonb('weekly').$type<WeeklySlot[]>().notNull(),
  exceptions: jsonb('exceptions').$type<AvailabilityException[]>().notNull(),
  ...auditColumns(),
});

export const timeOffTable = pgTable('time_off_requests', {
  ...child(),
  startsOn: day('starts_on').notNull(),
  endsOn: day('ends_on').notNull(),
  reason: varchar('reason', { length: 500 }),
  status: varchar('status', { length: 20 }).$type<TimeOff['status']>().notNull(),
  decidedBy: uuid('decided_by'),
  decidedAt: instant('decided_at'),
  decisionReason: varchar('decision_reason', { length: 500 }),
  ...auditColumns(),
});
