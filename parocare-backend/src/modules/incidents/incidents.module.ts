import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { CaregiverLookup, ClientLookup } from '../../shared/application/ports.js';
import type { Records } from '../../shared/application/records.js';
import type { Notifier, StaffDirectory } from '../../shared/notifications/ports.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { SchedulingService } from '../scheduling/application/scheduling-service.js';
import { IncidentService } from './application/incident-service.js';
import type { Entry, Incident } from './domain/incident.js';
import { incidentEntriesTable, incidentsTable } from './infrastructure/tables.js';

export function createIncidentsModule(deps: {
  database: DatabaseContext;
  records: Records;
  clients: ClientLookup;
  caregivers: CaregiverLookup;
  scheduling: SchedulingService;
  staff: () => StaffDirectory;
  notifier: Notifier;
  lockAgency: (tenantId: string) => Promise<void>;
  clock: AgencyClock;
}) {
  return {
    incidents: new IncidentService(
      {
        store: new DrizzleRecordStore<Incident>(deps.database, incidentsTable, 'Incident'),
        label: 'Incident',
        audit: 'incidents.record',
      },
      {
        store: new DrizzleRecordStore<Entry>(deps.database, incidentEntriesTable, 'Incident entry'),
        label: 'Incident entry',
        audit: 'incidents.entry',
      },
      deps.clients,
      deps.caregivers,
      deps.scheduling,
      deps.staff,
      deps.notifier,
      deps.lockAgency,
      deps.records,
      deps.clock,
    ),
  };
}
