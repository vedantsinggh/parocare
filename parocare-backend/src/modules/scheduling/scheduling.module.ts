import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { CaregiverLookup, ClientLookup } from '../../shared/application/ports.js';
import type { Records } from '../../shared/application/records.js';
import type { Notifier } from '../../shared/notifications/ports.js';
import type { Outbox } from '../../shared/outbox/outbox.js';
import type { OutboxHandler, OutboxHandlers } from '../../shared/outbox/outbox-worker.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { VisitListener } from './application/ports.js';
import { SchedulingService } from './application/scheduling-service.js';
import { EXTEND_SERIES, SeriesGenerator } from './application/series-generator.js';
import { VisitEditor } from './application/visit-editor.js';
import { VisitNotices } from './application/visit-notices.js';
import type { Visit, VisitSeries } from './domain/visit.js';
import { visitSeriesTable, visitsTable } from './infrastructure/tables.js';

export function createSchedulingModule(deps: {
  database: DatabaseContext;
  records: Records;
  clients: ClientLookup;
  caregivers: CaregiverLookup;
  clock: AgencyClock;
  notifier: Notifier;
  outbox: Outbox;
  /** Looked up when used, because coverage is built after this module. */
  listener: () => VisitListener;
}) {
  const { database, records, clients, caregivers, clock } = deps;
  const visits = {
    store: new DrizzleRecordStore<Visit>(database, visitsTable, 'Visit'),
    label: 'Visit',
    audit: 'scheduling.visit',
  };
  const series = {
    store: new DrizzleRecordStore<VisitSeries>(database, visitSeriesTable, 'Series'),
    label: 'Series',
    audit: 'scheduling.series',
  };
  const notices = new VisitNotices(deps.notifier, caregivers);
  const editor = new VisitEditor(visits, records, clients, caregivers, notices, deps.listener);
  const generator = new SeriesGenerator(series, editor, records, clock, deps.outbox);
  const scheduling = new SchedulingService(
    editor,
    series,
    generator,
    notices,
    records,
    clients,
    caregivers,
    clock,
  );
  const outboxHandlers: OutboxHandlers = new Map<string, readonly OutboxHandler[]>([
    [
      EXTEND_SERIES,
      [(event) => scheduling.extendSeries(event.tenantId, String(event.payload.seriesId))],
    ],
  ]);
  return { scheduling, outboxHandlers };
}

export type SchedulingModule = ReturnType<typeof createSchedulingModule>;
