import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { ClientLookup } from '../../shared/application/ports.js';
import type { Records } from '../../shared/application/records.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { ReviewService } from '../verification/application/review-service.js';
import { BillingService, type LockAgency } from './application/billing-service.js';
import type { Agreement, Draft, DraftLine } from './domain/billing.js';
import { agreementsTable, draftLinesTable, draftsTable } from './infrastructure/tables.js';

export function createBillingModule(deps: {
  database: DatabaseContext;
  records: Records;
  reviews: ReviewService;
  clients: ClientLookup;
  lockAgency: LockAgency;
  clock: AgencyClock;
}) {
  return {
    billing: new BillingService(
      {
        store: new DrizzleRecordStore<Agreement>(deps.database, agreementsTable, 'Agreement'),
        label: 'Agreement',
        audit: 'billing.agreement',
      },
      {
        store: new DrizzleRecordStore<Draft>(deps.database, draftsTable, 'Invoice draft'),
        label: 'Invoice draft',
        audit: 'billing.draft',
      },
      {
        store: new DrizzleRecordStore<DraftLine>(deps.database, draftLinesTable, 'Draft line'),
        label: 'Draft line',
        audit: 'billing.draftLine',
      },
      deps.reviews,
      deps.clients,
      deps.lockAgency,
      deps.records,
      deps.clock,
    ),
  };
}
