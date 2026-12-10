import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { Records } from '../../shared/application/records.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { ReviewService } from '../verification/application/review-service.js';
import {
  TimesheetService,
  type PayRates,
  type PeriodSettings,
} from './application/timesheet-service.js';
import type { Line, Period } from './domain/period.js';
import { timesheetLinesTable, timesheetPeriodsTable } from './infrastructure/tables.js';

export function createTimesheetsModule(deps: {
  database: DatabaseContext;
  records: Records;
  reviews: ReviewService;
  rates: PayRates;
  settings: PeriodSettings;
  clock: AgencyClock;
}) {
  return {
    timesheets: new TimesheetService(
      {
        store: new DrizzleRecordStore<Period>(
          deps.database,
          timesheetPeriodsTable,
          'Timesheet period',
        ),
        label: 'Timesheet period',
        audit: 'timesheets.period',
      },
      {
        store: new DrizzleRecordStore<Line>(deps.database, timesheetLinesTable, 'Timesheet line'),
        label: 'Timesheet line',
        audit: 'timesheets.line',
      },
      deps.reviews,
      deps.rates,
      deps.settings,
      deps.records,
      deps.clock,
    ),
  };
}
