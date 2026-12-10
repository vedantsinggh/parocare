import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { CaregiverLookup, ClientLookup } from '../../shared/application/ports.js';
import type { Records } from '../../shared/application/records.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { SchedulingService } from '../scheduling/application/scheduling-service.js';
import { VisitWorkService } from './application/visit-work-service.js';
import type { ClockEvent, VisitNote } from './domain/clock-event.js';
import { clockEventsTable, visitNotesTable, visitReviewsTable } from './infrastructure/tables.js';
import { ReviewService } from './application/review-service.js';
import type { Review } from './domain/review.js';

export function createVerificationModule(deps: {
  database: DatabaseContext;
  records: Records;
  scheduling: SchedulingService;
  caregivers: CaregiverLookup;
  clients: ClientLookup;
  clock: AgencyClock;
  tolerance: (tenantId: string) => Promise<number>;
  settled: () => (tenantId: string, date: string) => Promise<boolean>;
}) {
  const clocks = {
    store: new DrizzleRecordStore<ClockEvent>(deps.database, clockEventsTable, 'Clock event'),
    label: 'Clock event',
    audit: 'verification.clock',
  };
  return {
    reviews: new ReviewService(
      {
        store: new DrizzleRecordStore<Review>(deps.database, visitReviewsTable, 'Review'),
        label: 'Review',
        audit: 'verification.review',
      },
      clocks,
      deps.scheduling,
      deps.caregivers,
      deps.records,
      deps.clock,
      deps.tolerance,
      deps.settled,
    ),
    work: new VisitWorkService(
      clocks,
      {
        store: new DrizzleRecordStore<VisitNote>(deps.database, visitNotesTable, 'Note'),
        label: 'Note',
        audit: 'verification.note',
      },
      deps.scheduling,
      deps.caregivers,
      deps.clients,
      deps.records,
      deps.clock,
    ),
  };
}

export type VerificationModule = ReturnType<typeof createVerificationModule>;
