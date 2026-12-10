import { and, eq } from 'drizzle-orm';

import { agenciesTable as agencies } from '../../../database/agencies.table.js';
import type { DatabaseContext } from '../../../database/transaction.js';
import type { Settings, SettingsRepository, SettingsValues } from '../domain/settings.js';

export class DrizzleSettingsRepository implements SettingsRepository {
  constructor(private readonly database: DatabaseContext) {}

  async find(tenantId: string): Promise<Settings | null> {
    const rows = await this.database
      .current()
      .select({
        name: agencies.name,
        timezone: agencies.timezone,
        opsEmail: agencies.opsEmail,
        offerDeadlineMinutes: agencies.offerDeadlineMinutes,
        visitToleranceMinutes: agencies.visitToleranceMinutes,
        timesheetPeriod: agencies.timesheetPeriod,
        timesheetAnchor: agencies.timesheetAnchor,
        version: agencies.version,
      })
      .from(agencies)
      .where(eq(agencies.id, tenantId))
      .limit(1);
    return rows[0] ?? null;
  }

  async update(
    tenantId: string,
    values: SettingsValues,
    expectedVersion: number,
    actorId: string,
    at: Date,
  ): Promise<boolean> {
    const rows = await this.database
      .current()
      .update(agencies)
      .set({ ...values, updatedAt: at, updatedBy: actorId, version: expectedVersion + 1 })
      .where(and(eq(agencies.id, tenantId), eq(agencies.version, expectedVersion)))
      .returning({ id: agencies.id });
    return rows.length === 1;
  }
}
