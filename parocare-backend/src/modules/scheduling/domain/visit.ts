import { MINUTES_PER_DAY, weekday } from '../../../shared/eligibility/dates.js';
import type {
  EngagementPeriod,
  FindingCode,
  VisitSlot,
} from '../../../shared/eligibility/policy.js';
import { ValidationError } from '../../../shared/errors/domain-error.js';
import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export const VISIT_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'] as const;
export const SCOPES = ['this', 'future', 'all'] as const;
export type Scope = (typeof SCOPES)[number];

export type VisitTerms = {
  locationId: string;
  startMinute: number;
  endMinute: number;
  service: string | null;
  instructions: string | null;
};

export type Visit = RecordMeta &
  VisitTerms & {
    clientId: string;
    date: string;
    seriesId: string | null;
    /** The date the series gave it, kept if the visit moves. */
    seriesDate: string | null;
    /** Edited on its own, so changes to the series leave it alone. */
    isException: boolean;
    status: (typeof VISIT_STATUSES)[number];
    caregiverId: string | null;
    assignedAs: EngagementPeriod['type'] | null;
    overrideCodes: FindingCode[];
    overrideReason: string | null;
    overrideBy: string | null;
    publishedAt: Date | null;
    /** Offers ran out with nobody found. */
    escalatedAt: Date | null;
    cancelReason: string | null;
  };

export type VisitSeries = RecordMeta &
  VisitTerms & {
    clientId: string;
    caregiverId: string | null;
    /** 0 is Sunday. */
    weekdays: number[];
    startsOn: string;
    endsOn: string | null;
    generatedThrough: string | null;
  };

/** Blocks an authorized person may override with a reason. Never a clash or an exclusion. */
export const OVERRIDABLE: readonly FindingCode[] = ['credentialMissing', 'credentialExpired'];

export function slotOf(visit: Pick<Visit, 'date' | 'startMinute' | 'endMinute'>): VisitSlot {
  return { date: visit.date, startMinute: visit.startMinute, endMinute: visit.endMinute };
}

export function assertTimes({ startMinute, endMinute }: VisitTerms): void {
  if (
    startMinute < 0 ||
    startMinute >= MINUTES_PER_DAY ||
    endMinute <= startMinute ||
    endMinute > startMinute + MINUTES_PER_DAY
  ) {
    throw new ValidationError('A visit must end after it starts, within 24 hours');
  }
}

export function occursOn(series: VisitSeries, date: string): boolean {
  return (
    date >= series.startsOn &&
    (series.endsOn === null || date <= series.endsOn) &&
    series.weekdays.includes(weekday(date))
  );
}

/** Whether what was agreed with the caregiver differs. */
export function termsChanged(before: Visit, after: Visit): boolean {
  return (
    before.date !== after.date ||
    before.startMinute !== after.startMinute ||
    before.endMinute !== after.endMinute ||
    before.locationId !== after.locationId ||
    before.service !== after.service
  );
}
