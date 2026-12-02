import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { agenciesTable } from '../../../database/agencies.table.js';
import { auditColumns, instant } from '../../../database/columns.js';

export const usersTable = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => agenciesTable.id),
    email: varchar('email', { length: 320 }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }),
    status: varchar('status', { length: 20 })
      .$type<'invited' | 'active' | 'deactivated'>()
      .notNull(),
    ...auditColumns(),
  },
  (table) => [
    // One email, one agency: sign-in needs no agency choice.
    uniqueIndex('users_email_active_uidx')
      .on(table.email)
      .where(sql`${table.deletedAt} is null`),
    index('users_tenant_id_active_idx')
      .on(table.tenantId, table.id)
      .where(sql`${table.deletedAt} is null`),
    index('users_tenant_created_active_idx')
      .on(table.tenantId, table.createdAt, table.id)
      .where(sql`${table.deletedAt} is null`),
    check('users_version_positive', sql`${table.version} >= 1`),
  ],
);

export const userRolesTable = pgTable(
  'user_roles',
  {
    tenantId: uuid('tenant_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 30 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.role] })],
);

export const userPermissionsTable = pgTable(
  'user_permissions',
  {
    tenantId: uuid('tenant_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    permission: varchar('permission', { length: 100 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.permission] })],
);

export const oneTimeTokensTable = pgTable('one_time_tokens', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id')
    .notNull()
    .references(() => usersTable.id, { onDelete: 'cascade' }),
  purpose: varchar('purpose', { length: 30 }).$type<'invite' | 'password_reset'>().notNull(),
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  createdAt: instant('created_at').notNull(),
  expiresAt: instant('expires_at').notNull(),
  usedAt: instant('used_at'),
});

export const sessionsTable = pgTable('sessions', {
  id: uuid('id').primaryKey(),
  subjectId: uuid('subject_id').notNull(),
  audience: varchar('audience', { length: 20 }).$type<'agency' | 'platform'>().notNull(),
  familyId: uuid('family_id').notNull(),
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  createdAt: instant('created_at').notNull(),
  expiresAt: instant('expires_at').notNull(),
  rotatedAt: instant('rotated_at'),
  revokedAt: instant('revoked_at'),
});

export const operatorsTable = pgTable('platform_operators', {
  id: uuid('id').primaryKey(),
  email: varchar('email', { length: 320 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  isActive: boolean('is_active').notNull(),
  createdAt: instant('created_at').notNull(),
  updatedAt: instant('updated_at').notNull(),
});
