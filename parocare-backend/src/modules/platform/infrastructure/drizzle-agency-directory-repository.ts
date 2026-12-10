import { and, count, desc, eq, ilike } from 'drizzle-orm';

import type { DatabaseContext } from '../../../database/transaction.js';
import { agenciesTable as agencies } from '../../../database/agencies.table.js';
import type {
  AgencyDirectoryDetails,
  AgencyDirectoryEntry,
  AgencyDirectoryQuery,
  AgencyDirectoryRepository,
} from '../domain/agency-directory.js';
import type {
  AgencyLifecycleRepository,
  AgencyLifecycleState,
  AgencyLifecycleView,
} from '../domain/agency-lifecycle.js';

export class DrizzleAgencyDirectoryRepository
  implements AgencyDirectoryRepository, AgencyLifecycleRepository
{
  constructor(private readonly database: DatabaseContext) {}

  async list(
    query: AgencyDirectoryQuery,
  ): Promise<{ items: AgencyDirectoryEntry[]; totalItems: number }> {
    const search = query.search?.trim();
    const escapedSearch = search?.replace(/[\\%_]/g, '\\$&');
    const where = and(
      query.status ? eq(agencies.status, query.status) : undefined,
      escapedSearch ? ilike(agencies.name, `%${escapedSearch}%`) : undefined,
    );

    const [rows, totals] = await Promise.all([
      this.database
        .current()
        .select({
          id: agencies.id,
          name: agencies.name,
          status: agencies.status,
          createdAt: agencies.createdAt,
          updatedAt: agencies.updatedAt,
          version: agencies.version,
        })
        .from(agencies)
        .where(where)
        .orderBy(desc(agencies.createdAt), desc(agencies.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit),
      this.database.current().select({ total: count() }).from(agencies).where(where),
    ]);

    const items = rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
    return { items, totalItems: Number(totals[0]?.total ?? 0) };
  }

  async findById(id: string): Promise<AgencyDirectoryDetails | null> {
    const rows = await this.database
      .current()
      .select({
        id: agencies.id,
        name: agencies.name,
        status: agencies.status,
        createdAt: agencies.createdAt,
        updatedAt: agencies.updatedAt,
        updatedBy: agencies.updatedBy,
        version: agencies.version,
      })
      .from(agencies)
      .where(eq(agencies.id, id))
      .limit(1);
    const agency = rows[0];
    if (!agency) {
      return null;
    }
    return {
      ...agency,
      createdAt: agency.createdAt.toISOString(),
      updatedAt: agency.updatedAt.toISOString(),
    };
  }

  async findForUpdate(id: string): Promise<AgencyLifecycleState | null> {
    const rows = await this.database
      .current()
      .select({
        id: agencies.id,
        name: agencies.name,
        status: agencies.status,
        updatedAt: agencies.updatedAt,
        updatedBy: agencies.updatedBy,
        version: agencies.version,
      })
      .from(agencies)
      .where(eq(agencies.id, id))
      .limit(1)
      .for('update');
    return rows[0] ?? null;
  }

  async updateStatus(input: {
    id: string;
    expectedVersion: number;
    status: 'active' | 'suspended';
    updatedBy: string;
    updatedAt: Date;
  }): Promise<AgencyLifecycleView | null> {
    const rows = await this.database
      .current()
      .update(agencies)
      .set({
        status: input.status,
        updatedBy: input.updatedBy,
        updatedAt: input.updatedAt,
        version: input.expectedVersion + 1,
      })
      .where(and(eq(agencies.id, input.id), eq(agencies.version, input.expectedVersion)))
      .returning({
        id: agencies.id,
        name: agencies.name,
        status: agencies.status,
        updatedAt: agencies.updatedAt,
        updatedBy: agencies.updatedBy,
        version: agencies.version,
      });
    const agency = rows[0];
    if (!agency) {
      return null;
    }
    return { ...agency, updatedAt: agency.updatedAt.toISOString() };
  }
}
