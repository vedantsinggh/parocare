import { bigint, boolean, date, integer, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

import { auditColumns } from '../../../database/columns.js';
import type { Agreement, Draft } from '../domain/billing.js';

const day = (name: string) => date(name, { mode: 'string' });
const cents = (name: string) => bigint(name, { mode: 'number' });

export const agreementsTable = pgTable('billing_agreements', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  clientId: uuid('client_id').notNull(),
  basis: varchar('basis', { length: 20 }).$type<Agreement['basis']>().notNull(),
  rateCents: integer('rate_cents'),
  minimumMinutes: integer('minimum_minutes'),
  roundingMinutes: integer('rounding_minutes'),
  taxBasisPoints: integer('tax_basis_points'),
  startsOn: day('starts_on').notNull(),
  endsOn: day('ends_on'),
  notes: varchar('notes', { length: 500 }),
  ...auditColumns(),
});

export const draftsTable = pgTable('invoice_drafts', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  clientId: uuid('client_id').notNull(),
  startsOn: day('starts_on').notNull(),
  endsOn: day('ends_on').notNull(),
  status: varchar('status', { length: 20 }).$type<Draft['status']>().notNull(),
  billableMinutes: integer('billable_minutes').notNull(),
  subtotalCents: cents('subtotal_cents'),
  taxCents: cents('tax_cents'),
  totalCents: cents('total_cents'),
  voidReason: varchar('void_reason', { length: 500 }),
  ...auditColumns(),
});

export const draftLinesTable = pgTable('invoice_draft_lines', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  draftId: uuid('draft_id').notNull(),
  visitId: uuid('visit_id').notNull(),
  date: day('date').notNull(),
  actualMinutes: integer('actual_minutes'),
  billedMinutes: integer('billed_minutes').notNull(),
  rateCents: integer('rate_cents'),
  amountCents: cents('amount_cents'),
  live: boolean('live').notNull(),
  ...auditColumns(),
});
