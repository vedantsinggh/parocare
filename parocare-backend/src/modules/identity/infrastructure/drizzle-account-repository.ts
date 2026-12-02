import { and, asc, count, desc, eq, ilike, inArray, isNull, or, type SQL } from 'drizzle-orm';

import { activeInTenant } from '../../../database/columns.js';
import { isUniqueViolation } from '../../../database/postgres-errors.js';
import type { DatabaseContext } from '../../../database/transaction.js';
import { DuplicateError, ValidationError } from '../../../shared/errors/domain-error.js';
import { pageOffset } from '../../../shared/pagination/page.js';
import { Account } from '../domain/account.js';
import type { AccountListQuery, AccountRepository } from '../domain/repositories.js';
import type { RoleKey } from '../domain/roles.js';
import { userPermissionsTable, userRolesTable, usersTable as users } from './tables.js';

type Row = typeof users.$inferSelect;

const sortColumns = {
  created_at: users.createdAt,
  name: users.name,
  email: users.email,
} as const;

function searchFilter(search: string | undefined): SQL | undefined {
  if (!search) {
    return undefined;
  }
  const pattern = `%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  return or(ilike(users.name, pattern), ilike(users.email, pattern));
}

export class DrizzleAccountRepository implements AccountRepository {
  constructor(private readonly database: DatabaseContext) {}

  async insert(account: Account): Promise<void> {
    const { roles, extraPermissions, ...row } = account.snapshot();
    try {
      await this.database.run(async () => {
        await this.database.current().insert(users).values(row);
        await this.writeGrants(row.tenantId, row.id, roles, extraPermissions);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DuplicateError('Account', 'email', { cause: error });
      }
      throw error;
    }
  }

  async update(account: Account, expectedVersion: number): Promise<boolean> {
    const state = account.snapshot();
    if (state.version !== expectedVersion + 1) {
      throw new ValidationError('Account version was not incremented');
    }
    return this.database.run(async () => {
      const updated = await this.database
        .current()
        .update(users)
        .set({
          name: state.name,
          passwordHash: state.passwordHash,
          status: state.status,
          updatedAt: state.updatedAt,
          updatedBy: state.updatedBy,
          version: state.version,
        })
        .where(
          activeInTenant(
            users,
            state.tenantId,
            eq(users.id, state.id),
            eq(users.version, expectedVersion),
          ),
        )
        .returning({ id: users.id });
      if (updated.length !== 1) {
        return false;
      }
      await this.database
        .current()
        .delete(userRolesTable)
        .where(eq(userRolesTable.userId, state.id));
      await this.database
        .current()
        .delete(userPermissionsTable)
        .where(eq(userPermissionsTable.userId, state.id));
      await this.writeGrants(state.tenantId, state.id, state.roles, state.extraPermissions);
      return true;
    });
  }

  async findById(tenantId: string, id: string): Promise<Account | null> {
    return this.one(activeInTenant(users, tenantId, eq(users.id, id)));
  }

  async findForAuthentication(by: { id: string } | { email: string }): Promise<Account | null> {
    const match = 'id' in by ? eq(users.id, by.id) : eq(users.email, by.email);
    return this.one(and(match, isNull(users.deletedAt)) as SQL);
  }

  async list(
    tenantId: string,
    query: AccountListQuery,
  ): Promise<{ items: Account[]; totalItems: number }> {
    const where = activeInTenant(
      users,
      tenantId,
      searchFilter(query.search),
      query.status ? eq(users.status, query.status) : undefined,
    );
    const column = sortColumns[query.sort];
    const rows = await this.database
      .current()
      .select()
      .from(users)
      .where(where)
      .orderBy(query.direction === 'asc' ? asc(column) : desc(column), asc(users.id))
      .limit(query.pageSize)
      .offset(pageOffset(query.page, query.pageSize));
    const totals = await this.database
      .current()
      .select({ total: count() })
      .from(users)
      .where(where);
    return { items: await this.withGrants(rows), totalItems: Number(totals[0]?.total ?? 0) };
  }

  async findMany(tenantId: string, ids: readonly string[]): Promise<Account[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.many(activeInTenant(users, tenantId, inArray(users.id, [...ids])));
  }

  async listActive(tenantId: string): Promise<Account[]> {
    return this.many(activeInTenant(users, tenantId, eq(users.status, 'active')));
  }

  private async many(where: SQL): Promise<Account[]> {
    const rows = await this.database.current().select().from(users).where(where);
    return this.withGrants(rows);
  }

  async countActiveOwners(tenantId: string): Promise<number> {
    const rows = await this.database
      .current()
      .select({ total: count() })
      .from(users)
      .innerJoin(userRolesTable, eq(userRolesTable.userId, users.id))
      .where(
        activeInTenant(
          users,
          tenantId,
          eq(users.status, 'active'),
          eq(userRolesTable.role, 'owner'),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  private async one(where: SQL): Promise<Account | null> {
    const rows = await this.database.current().select().from(users).where(where).limit(1);
    return (await this.withGrants(rows))[0] ?? null;
  }

  private async withGrants(rows: Row[]): Promise<Account[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const roles = await this.database
      .current()
      .select()
      .from(userRolesTable)
      .where(inArray(userRolesTable.userId, ids))
      .orderBy(asc(userRolesTable.role));
    const permissions = await this.database
      .current()
      .select()
      .from(userPermissionsTable)
      .where(inArray(userPermissionsTable.userId, ids))
      .orderBy(asc(userPermissionsTable.permission));
    return rows.map((row) =>
      Account.restore({
        ...row,
        roles: roles.filter((item) => item.userId === row.id).map((item) => item.role as RoleKey),
        extraPermissions: permissions
          .filter((item) => item.userId === row.id)
          .map((item) => item.permission),
      }),
    );
  }

  private async writeGrants(
    tenantId: string,
    userId: string,
    roles: readonly string[],
    permissions: readonly string[],
  ): Promise<void> {
    await this.database
      .current()
      .insert(userRolesTable)
      .values(roles.map((role) => ({ tenantId, userId, role })));
    if (permissions.length > 0) {
      await this.database
        .current()
        .insert(userPermissionsTable)
        .values(permissions.map((permission) => ({ tenantId, userId, permission })));
    }
  }
}
