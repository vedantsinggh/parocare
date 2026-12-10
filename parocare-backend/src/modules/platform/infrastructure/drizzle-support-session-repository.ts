import { and, count, desc, eq, gt, isNull, lte, sql, type SQL } from 'drizzle-orm';
import type { DatabaseContext } from '../../../database/transaction.js';
import { agenciesTable } from '../../../database/agencies.table.js';
import { supportSessionsTable as sessions } from '../../../database/platform.tables.js';
import type {
  SupportSession,
  SupportSessionQuery,
  SupportSessionRepository,
} from '../domain/support-session.js';

function map(row: typeof sessions.$inferSelect): SupportSession {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}

export class DrizzleSupportSessionRepository implements SupportSessionRepository {
  constructor(private readonly database: DatabaseContext) {}

  async agencyExists(id: string): Promise<boolean> {
    return (
      await this.database
        .current()
        .select({ id: agenciesTable.id })
        .from(agenciesTable)
        .where(eq(agenciesTable.id, id))
        .limit(1)
    ).length > 0;
  }

  async create(session: SupportSession): Promise<void> {
    await this.database.current().insert(sessions).values({
      ...session,
      createdAt: new Date(session.createdAt),
      expiresAt: new Date(session.expiresAt),
      endedAt: session.endedAt ? new Date(session.endedAt) : null,
    });
  }

  async list(query: SupportSessionQuery, now: Date): Promise<{ items: SupportSession[]; totalItems: number }> {
    const filters: (SQL | undefined)[] = [
      query.agencyId ? eq(sessions.tenantId, query.agencyId) : undefined,
    ];
    // Add status predicates separately so status is evaluated against the injected clock.
    let statusFilter: SQL | undefined;
    if (query.status === 'ended') statusFilter = sql`${sessions.endedAt} is not null`;
    if (query.status === 'active') statusFilter = and(isNull(sessions.endedAt), gt(sessions.expiresAt, now));
    if (query.status === 'expired') statusFilter = and(isNull(sessions.endedAt), lte(sessions.expiresAt, now));
    const where = and(...filters, statusFilter);
    const [rows, totals] = await Promise.all([
      this.database.current().select().from(sessions).where(where)
        .orderBy(desc(sessions.createdAt), desc(sessions.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit),
      this.database.current().select({ total: count() }).from(sessions).where(where),
    ]);
    return { items: rows.map(map), totalItems: Number(totals[0]?.total ?? 0) };
  }

  async findById(id: string, lock = false): Promise<SupportSession | null> {
    const query = this.database.current().select().from(sessions).where(eq(sessions.id, id)).limit(1);
    const rows = lock ? await query.for('update') : await query;
    const row = rows[0];
    return row ? map(row) : null;
  }

  async end(
    id: string,
    operatorId: string,
    endedAt: Date,
    requestId: string,
  ): Promise<SupportSession | null> {
    const rows = await this.database
      .current()
      .update(sessions)
      .set({ endedAt, endedByOperatorId: operatorId, endRequestId: requestId })
      .where(and(eq(sessions.id, id), isNull(sessions.endedAt)))
      .returning();
    return rows[0] ? map(rows[0]) : null;
  }
}
