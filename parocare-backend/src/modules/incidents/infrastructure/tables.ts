import { bigint, integer, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns, instant } from '../../../database/columns.js';
import type { Entry, Incident } from '../domain/incident.js';

export const incidentsTable = pgTable('incidents', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  summary: varchar('summary', { length: 200 }).notNull(),
  description: text('description'),
  severity: varchar('severity', { length: 10 }).$type<Incident['severity']>().notNull(),
  status: varchar('status', { length: 10 }).$type<Incident['status']>().notNull(),
  ownerId: uuid('owner_id'),
  clientId: uuid('client_id'),
  caregiverId: uuid('caregiver_id'),
  visitId: uuid('visit_id'),
  resolution: text('resolution'),
  resolvedAt: instant('resolved_at'),
  resolvedBy: uuid('resolved_by'),
  ...auditColumns(),
});

export const incidentEntriesTable = pgTable('incident_entries', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  incidentId: uuid('incident_id').notNull(),
  kind: varchar('kind', { length: 20 }).$type<Entry['kind']>().notNull(),
  body: text('body').notNull(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  ...auditColumns(),
});
