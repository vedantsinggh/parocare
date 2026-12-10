import { MINUTES_PER_DAY } from '../../../shared/eligibility/dates.js';
import { ValidationError } from '../../../shared/errors/domain-error.js';
import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export const CAREGIVER_STATUSES = ['active', 'inactive'] as const;
export const ENGAGEMENT_TYPES = ['employee', 'contractor'] as const;
export const TIME_OFF_STATUSES = ['pending', 'approved', 'declined'] as const;

export type Caregiver = RecordMeta & {
  name: string;
  email: string | null;
  phone: string | null;
  status: (typeof CAREGIVER_STATUSES)[number];
  skills: string[];
  /** The account this person signs in with, if any. */
  userId: string | null;
  /** Guidance for suggestions, never a legal limit. */
  preferredWeeklyMinutes: number | null;
};

/** Employee and contractor work are separate records, not a flag on the profile. */
export type Engagement = RecordMeta & {
  caregiverId: string;
  type: (typeof ENGAGEMENT_TYPES)[number];
  startsOn: string;
  endsOn: string | null;
  /** Hourly, in cents. Blank until agreed. */
  payRateCents: number | null;
};

export type CredentialType = RecordMeta & {
  name: string;
  /** Required of every caregiver, whatever the client asks for. */
  mandatory: boolean;
};

export type Credential = RecordMeta & {
  caregiverId: string;
  credentialTypeId: string;
  reference: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
};

export type WeeklySlot = { weekday: number; startMinute: number; endMinute: number };
export type AvailabilityException = {
  date: string;
  startMinute: number;
  endMinute: number;
  available: boolean;
};

export type Availability = RecordMeta & {
  caregiverId: string;
  weekly: WeeklySlot[];
  exceptions: AvailabilityException[];
};

export type TimeOff = RecordMeta & {
  caregiverId: string;
  startsOn: string;
  endsOn: string;
  reason: string | null;
  status: (typeof TIME_OFF_STATUSES)[number];
  decidedBy: string | null;
  decidedAt: Date | null;
  decisionReason: string | null;
};

type Period = { startsOn: string; endsOn: string | null };

export function periodsOverlap(left: Period, right: Period): boolean {
  return (
    (right.endsOn === null || left.startsOn <= right.endsOn) &&
    (left.endsOn === null || right.startsOn <= left.endsOn)
  );
}

export function assertPeriod(period: Period): void {
  if (period.endsOn !== null && period.endsOn < period.startsOn) {
    throw new ValidationError('The end date is before the start date');
  }
}

export function assertRanges(ranges: ReadonlyArray<{ startMinute: number; endMinute: number }>) {
  const invalid = ranges.some(
    (range) =>
      range.startMinute < 0 ||
      range.endMinute > MINUTES_PER_DAY ||
      range.endMinute <= range.startMinute,
  );
  if (invalid) {
    throw new ValidationError('Each time range must end after it starts, within one day');
  }
}
