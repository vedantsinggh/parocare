import { boolean, date, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns } from '../../../database/columns.js';
import type { ClientStatus } from '../domain/client.js';

const base = () => ({
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
});
const child = () => ({ ...base(), clientId: uuid('client_id').notNull() });
const status = (name: string) => varchar(name, { length: 20 }).$type<ClientStatus>();

export const clientsTable = pgTable('clients', {
  ...base(),
  name: varchar('name', { length: 200 }).notNull(),
  preferredName: varchar('preferred_name', { length: 200 }),
  dateOfBirth: date('date_of_birth', { mode: 'string' }),
  serviceNotes: text('service_notes'),
  status: status('status').notNull(),
  ...auditColumns(),
});

export const clientContactsTable = pgTable('client_contacts', {
  ...child(),
  name: varchar('name', { length: 200 }).notNull(),
  relationship: varchar('relationship', { length: 100 }),
  phone: varchar('phone', { length: 40 }),
  email: varchar('email', { length: 320 }),
  isPrimary: boolean('is_primary').notNull(),
  canAuthorize: boolean('can_authorize').notNull(),
  authorityNote: varchar('authority_note', { length: 500 }),
  ...auditColumns(),
});

export const clientLocationsTable = pgTable('client_locations', {
  ...child(),
  label: varchar('label', { length: 100 }).notNull(),
  addressLine1: varchar('address_line1', { length: 200 }).notNull(),
  addressLine2: varchar('address_line2', { length: 200 }),
  city: varchar('city', { length: 100 }).notNull(),
  province: varchar('province', { length: 50 }).notNull(),
  postalCode: varchar('postal_code', { length: 20 }).notNull(),
  accessNotes: text('access_notes'),
  isPrimary: boolean('is_primary').notNull(),
  ...auditColumns(),
});

export const clientRequirementsTable = pgTable('client_requirements', {
  ...child(),
  serviceType: varchar('service_type', { length: 200 }),
  careNotes: text('care_notes'),
  requiredCredentialTypeIds: uuid('required_credential_type_ids').array().notNull(),
  requiredSkills: text('required_skills').array().notNull(),
  excludedCaregiverIds: uuid('excluded_caregiver_ids').array().notNull(),
  ...auditColumns(),
});

export const clientStatusHistoryTable = pgTable('client_status_history', {
  ...child(),
  fromStatus: status('from_status'),
  toStatus: status('to_status').notNull(),
  reason: varchar('reason', { length: 500 }).notNull(),
  ...auditColumns(),
});
