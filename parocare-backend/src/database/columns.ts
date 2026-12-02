import { and, eq, isNull, type SQL } from 'drizzle-orm';
import { integer, timestamp, uuid, type PgColumn } from 'drizzle-orm/pg-core';

export function instant(name: string) {
  return timestamp(name, { withTimezone: true, mode: 'date' });
}

/** Audit, soft delete and optimistic version columns carried by every tenant record. */
export function auditColumns() {
  return {
    createdAt: instant('created_at').notNull(),
    updatedAt: instant('updated_at').notNull(),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    deletedAt: instant('deleted_at'),
    deletedBy: uuid('deleted_by'),
    version: integer('version').notNull().default(1),
  };
}

/** The filter every tenant query starts from: this tenant, not soft deleted. */
export function activeInTenant(
  table: { tenantId: PgColumn; deletedAt: PgColumn },
  tenantId: string,
  ...filters: Array<SQL | undefined>
): SQL {
  const where = and(eq(table.tenantId, tenantId), isNull(table.deletedAt), ...filters);
  if (!where) {
    throw new Error('Query is missing its tenant filter');
  }
  return where;
}
