import type { DatabaseContext } from '../../database/transaction.js';
import type { AgencyClock } from '../../shared/time/agency-clock.js';
import type { ReviewService } from '../verification/application/review-service.js';
import { ReportingService } from './application/reporting-service.js';
import { DrizzleReportingRepository } from './infrastructure/reporting-repository.js';

export function createReportingModule(deps: {
  database: DatabaseContext;
  clock: AgencyClock;
  reviews: ReviewService;
}) {
  return {
    reporting: new ReportingService(
      new DrizzleReportingRepository(deps.database),
      deps.clock,
      deps.reviews,
    ),
  };
}
