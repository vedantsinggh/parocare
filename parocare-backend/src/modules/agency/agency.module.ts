import type { DatabaseContext } from '../../database/transaction.js';
import type { AgencyToday } from '../../shared/application/ports.js';
import type { AuditLog } from '../../shared/audit/audit-log.js';
import type { Clock } from '../../shared/clock/clock.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import { toInstant, toWall, wallText } from '../../shared/time/zoned.js';
import { SettingsService } from './application/settings-service.js';
import { DrizzleSettingsRepository } from './infrastructure/drizzle-settings-repository.js';

export function createAgencyModule(deps: {
  database: DatabaseContext;
  clock: Clock;
  audit: AuditLog;
}) {
  const repository = new DrizzleSettingsRepository(deps.database);
  const zone = async (tenantId: string) =>
    (await repository.find(tenantId))?.timezone ?? 'America/Vancouver';
  const clock: AgencyClock = {
    now: async (tenantId) => toWall(await zone(tenantId), deps.clock.now()),
    toInstant: async (tenantId, wall) => toInstant(await zone(tenantId), wall),
    text: async (tenantId, instant) => wallText(await zone(tenantId), instant),
  };
  const today: AgencyToday = async (tenantId) => (await clock.now(tenantId)).date;
  return {
    clock,
    today,
    settings: new SettingsService(repository, deps.clock, deps.database, deps.audit),
    /** Replies to Parocare mail go to the agency's operations address. */
    replyTo: async (tenantId: string): Promise<string | null> =>
      (await repository.find(tenantId))?.opsEmail ?? null,
    periodSettings: async (tenantId: string) => {
      const found = await repository.find(tenantId);
      return {
        kind: found?.timesheetPeriod ?? ('biweekly' as const),
        anchor: found?.timesheetAnchor ?? '2026-01-05',
      };
    },
    visitTolerance: async (tenantId: string): Promise<number> =>
      (await repository.find(tenantId))?.visitToleranceMinutes ?? 15,
    offerDeadlineMinutes: async (tenantId: string): Promise<number | null> =>
      (await repository.find(tenantId))?.offerDeadlineMinutes ?? null,
  };
}

export type AgencyModule = ReturnType<typeof createAgencyModule>;
