import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { CaregiverLookup, ClientLookup } from '../../shared/application/ports.js';
import type { Records } from '../../shared/application/records.js';
import type { Notifier, StaffDirectory } from '../../shared/notifications/ports.js';
import type { Outbox } from '../../shared/outbox/outbox.js';
import type { OutboxHandler, OutboxHandlers } from '../../shared/outbox/outbox-worker.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { SchedulingService } from '../scheduling/application/scheduling-service.js';
import { CoverageService, OFFER_DEADLINE } from './application/coverage-service.js';
import type { CallOff, Offer } from './domain/coverage.js';
import { callOffsTable, offersTable } from './infrastructure/tables.js';

export function createCoverageModule(deps: {
  database: DatabaseContext;
  records: Records;
  scheduling: SchedulingService;
  clients: ClientLookup;
  caregivers: CaregiverLookup;
  clock: AgencyClock;
  notifier: Notifier;
  staff: () => StaffDirectory;
  outbox: Outbox;
  defaultDeadline: (tenantId: string) => Promise<number | null>;
}) {
  const coverage = new CoverageService(
    {
      store: new DrizzleRecordStore<CallOff>(deps.database, callOffsTable, 'Call-off'),
      label: 'Call-off',
      audit: 'coverage.callOff',
    },
    {
      store: new DrizzleRecordStore<Offer>(deps.database, offersTable, 'Offer'),
      label: 'Offer',
      audit: 'coverage.offer',
    },
    deps.scheduling,
    deps.caregivers,
    async (tenantId, ids) => {
      const places = await deps.clients.locations(tenantId, ids);
      return new Map(places.map((place) => [place.id, place.city]));
    },
    deps.records,
    deps.clock,
    deps.notifier,
    deps.staff,
    deps.outbox,
    deps.defaultDeadline,
  );
  const outboxHandlers: OutboxHandlers = new Map<string, readonly OutboxHandler[]>([
    [
      OFFER_DEADLINE,
      [(event) => coverage.deadlineReached(event.tenantId, String(event.payload.offerId))],
    ],
  ]);
  return { coverage, outboxHandlers };
}

export type CoverageModule = ReturnType<typeof createCoverageModule>;
