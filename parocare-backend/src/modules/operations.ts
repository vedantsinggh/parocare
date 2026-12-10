import type { DatabaseContext } from '../database/transaction.js';
import type { FutureVisits } from '../shared/application/ports.js';
import { Records } from '../shared/application/records.js';
import type { AuditLog } from '../shared/audit/audit-log.js';
import type { Clock } from '../shared/clock/clock.js';
import type { IdGenerator } from '../shared/ids/id-generator.js';
import type { Notifier } from '../shared/notifications/ports.js';
import type { Outbox } from '../shared/outbox/outbox.js';
import type { OutboxHandlers } from '../shared/outbox/outbox-worker.js';
import type { AgencyModule } from './agency/agency.module.js';
import { createCaregiversModule } from './caregivers/caregivers.module.js';
import { createClientsModule } from './clients/clients.module.js';
import { createCoverageModule, type CoverageModule } from './coverage/coverage.module.js';
import type { IdentityModule } from './identity/identity.module.js';
import { createSchedulingModule, type SchedulingModule } from './scheduling/scheduling.module.js';
import { lockAgency } from '../database/lock-agency.js';
import { createBillingModule } from './billing/billing.module.js';
import { createIncidentsModule } from './incidents/incidents.module.js';
import { createTimesheetsModule } from './timesheets/timesheets.module.js';
import { createVerificationModule } from './verification/verification.module.js';
import { createReportingModule } from './reporting/reporting.module.js';

/** Builds the modules that work on visits. They refer to each other, so some links are late. */
export function createOperations(deps: {
  database: DatabaseContext;
  clock: Clock;
  ids: IdGenerator;
  audit: AuditLog;
  outbox: Outbox;
  notifier: Notifier;
  agency: AgencyModule;
  identity: () => IdentityModule;
}) {
  const { database, outbox, notifier, agency } = deps;
  const records = new Records(deps.clock, deps.ids, deps.audit, database);
  const staff = () => deps.identity().directory;
  const visits: FutureVisits = {
    forClient: (...args) => scheduling.scheduling.forClient(...args),
    forCaregiver: (...args) => scheduling.scheduling.forCaregiver(...args),
  };
  const caregivers = createCaregiversModule({
    database,
    records,
    visits,
    today: agency.today,
    staff,
    notifier,
    invite: async (actor, person) => {
      const account = await deps
        .identity()
        .accounts.invite(actor, { ...person, roles: ['caregiver'], extraPermissions: [] });
      return account.id;
    },
  });
  const clients = createClientsModule({
    database,
    records,
    caregivers: caregivers.lookup,
    visits,
    today: agency.today,
  });
  const lookups = { clients: clients.lookup, caregivers: caregivers.lookup, clock: agency.clock };
  const scheduling: SchedulingModule = createSchedulingModule({
    database,
    records,
    ...lookups,
    notifier,
    outbox,
    listener: () => (actor, change) => coverage.coverage.visitChanged(actor, change),
  });
  const coverage: CoverageModule = createCoverageModule({
    database,
    records,
    ...lookups,
    scheduling: scheduling.scheduling,
    notifier,
    staff,
    outbox,
    defaultDeadline: agency.offerDeadlineMinutes,
  });
  const verification = createVerificationModule({
    database,
    records,
    ...lookups,
    scheduling: scheduling.scheduling,
    tolerance: agency.visitTolerance,
    settled: () => (tenantId, date) => timesheets.timesheets.isSettled(tenantId, date),
  });
  const timesheets = createTimesheetsModule({
    database,
    records,
    reviews: verification.reviews,
    rates: caregivers.payRates,
    settings: agency.periodSettings,
    clock: agency.clock,
  });
  const billing = createBillingModule({
    database,
    records,
    reviews: verification.reviews,
    clients: clients.lookup,
    lockAgency: lockAgency(database),
    clock: agency.clock,
  });
  const incidents = createIncidentsModule({
    database,
    records,
    ...lookups,
    scheduling: scheduling.scheduling,
    staff,
    notifier,
    lockAgency: lockAgency(database),
  });
  const reporting = createReportingModule({
    database,
    clock: agency.clock,
    reviews: verification.reviews,
  });
  const outboxHandlers: OutboxHandlers = new Map([
    ...scheduling.outboxHandlers,
    ...coverage.outboxHandlers,
  ]);
  return {
    clients,
    caregivers,
    scheduling,
    coverage,
    verification,
    timesheets,
    billing,
    incidents,
    reporting,
    outboxHandlers,
  };
}

export type Operations = ReturnType<typeof createOperations>;
