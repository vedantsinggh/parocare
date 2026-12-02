import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';

import { ConflictError, DuplicateError } from '../shared/errors/domain-error.js';
import { pageOffset } from '../shared/pagination/page.js';
import type {
  ListOptions,
  PageOptions,
  RecordMeta,
  RecordStore,
} from '../shared/persistence/record-store.js';
import { activeInTenant } from './columns.js';
import { isExclusionViolation, isUniqueViolation } from './postgres-errors.js';
import type { DatabaseContext } from './transaction.js';

type TenantTable = PgTable & {
  id: PgColumn;
  tenantId: PgColumn;
  deletedAt: PgColumn;
  version: PgColumn;
};

/** The table's row type must match T; a migration test keeps tables and SQL aligned. */
export class DrizzleRecordStore<T extends RecordMeta> implements RecordStore<T> {
  constructor(
    private readonly database: DatabaseContext,
    private readonly table: TenantTable,
    /** Names the record in a duplicate error. */
    private readonly label: string,
  ) {}

  async list(tenantId: string, options: ListOptions<T> = {}): Promise<T[]> {
    if (this.matchesNothing(options)) {
      return [];
    }
    const rows = await this.database
      .current()
      .select()
      .from(this.table as PgTable)
      .where(this.where(tenantId, options))
      .orderBy(...this.order(options));
    return rows as unknown as T[];
  }

  async page(
    tenantId: string,
    options: PageOptions<T>,
  ): Promise<{ items: T[]; totalItems: number }> {
    if (this.matchesNothing(options)) {
      return { items: [], totalItems: 0 };
    }
    const where = this.where(tenantId, options, this.search(options.search));
    const rows = await this.database
      .current()
      .select()
      .from(this.table as PgTable)
      .where(where)
      .orderBy(...this.order(options))
      .limit(options.pageSize)
      .offset(pageOffset(options.page, options.pageSize));
    const totals = await this.database
      .current()
      .select({ total: count() })
      .from(this.table as PgTable)
      .where(where);
    return { items: rows as unknown as T[], totalItems: Number(totals[0]?.total ?? 0) };
  }

  async find(tenantId: string, id: string): Promise<T | null> {
    const rows = await this.database
      .current()
      .select()
      .from(this.table as PgTable)
      .where(activeInTenant(this.table, tenantId, eq(this.table.id, id)));
    return (rows[0] as unknown as T | undefined) ?? null;
  }

  async lock(tenantId: string, id: string): Promise<T | null> {
    const rows = await this.database
      .current()
      .select()
      .from(this.table as PgTable)
      .where(activeInTenant(this.table, tenantId, eq(this.table.id, id)))
      .for('update');
    return (rows[0] as unknown as T | undefined) ?? null;
  }

  async insert(record: T): Promise<void> {
    await this.unique(() =>
      this.database
        .current()
        .insert(this.table)
        .values(record as never),
    );
  }

  async update(record: T, expectedVersion: number): Promise<boolean> {
    const rows = await this.unique(() =>
      this.database
        .current()
        .update(this.table)
        .set(record as never)
        .where(
          activeInTenant(
            this.table,
            record.tenantId,
            eq(this.table.id, record.id),
            eq(this.table.version, expectedVersion),
          ),
        )
        .returning({ id: this.table.id }),
    );
    return (rows as unknown[]).length === 1;
  }

  private async unique<R>(write: () => PromiseLike<R>): Promise<R> {
    try {
      // A savepoint, so a rejected write leaves the surrounding transaction usable.
      return await this.database.run(async () => write());
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DuplicateError(this.label, 'these details', { cause: error });
      }
      if (isExclusionViolation(error)) {
        throw new ConflictError('DOUBLE_BOOKED', 'Already assigned to a visit at this time', {
          cause: error,
        });
      }
      throw error;
    }
  }

  private column(name: string): PgColumn {
    const column = (this.table as unknown as Record<string, PgColumn | undefined>)[name];
    if (!column) {
      throw new Error(`Unknown column ${name}`);
    }
    return column;
  }

  private matchesNothing(options: ListOptions<T>): boolean {
    return Object.values(options.where ?? {}).some(
      (value) => Array.isArray(value) && value.length === 0,
    );
  }

  private where(tenantId: string, options: ListOptions<T>, search?: SQL): SQL {
    const filters = Object.entries(options.where ?? {})
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => {
        const column = this.column(name);
        if (value === null) {
          return isNull(column);
        }
        return Array.isArray(value) ? inArray(column, value) : eq(column, value);
      });
    const { between } = options;
    if (between?.from !== undefined) {
      filters.push(gte(this.column(between.field), between.from));
    }
    if (between?.to !== undefined) {
      filters.push(lte(this.column(between.field), between.to));
    }
    return activeInTenant(this.table, tenantId, search, and(...filters));
  }

  private search(search: PageOptions<T>['search']): SQL | undefined {
    if (!search?.text) {
      return undefined;
    }
    const pattern = `%${search.text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
    return or(...search.fields.map((field) => ilike(this.column(field), pattern)));
  }

  private order(options: ListOptions<T>): SQL[] {
    const direction = options.direction === 'desc' ? desc : asc;
    return [direction(this.column(options.orderBy ?? 'createdAt')), asc(this.table.id)];
  }
}
