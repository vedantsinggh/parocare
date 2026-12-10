import { addDays, daysBetween } from '../../../shared/eligibility/dates.js';
import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export const PERIOD_KINDS = ['weekly', 'biweekly', 'semimonthly'] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

export type Span = { startsOn: string; endsOn: string };

function lastOfMonth(date: string): string {
  const [year, month] = date.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** The pay period a date falls in. Weekly and two-weekly periods count from the anchor. */
export function periodOf(date: string, kind: PeriodKind, anchor: string): Span {
  if (kind === 'semimonthly') {
    const first = `${date.slice(0, 8)}01`;
    return date.slice(8) <= '15'
      ? { startsOn: first, endsOn: `${date.slice(0, 8)}15` }
      : { startsOn: `${date.slice(0, 8)}16`, endsOn: lastOfMonth(date) };
  }
  const length = kind === 'weekly' ? 7 : 14;
  const offset = daysBetween(anchor, date);
  const startsOn = addDays(anchor, Math.floor(offset / length) * length);
  return { startsOn, endsOn: addDays(startsOn, length - 1) };
}

/** The periods ending on or before the one containing `date`, newest first. */
export function recentPeriods(date: string, kind: PeriodKind, anchor: string, count: number) {
  const periods: Span[] = [];
  let at = date;
  for (let index = 0; index < count; index += 1) {
    const period = periodOf(at, kind, anchor);
    periods.push(period);
    at = addDays(period.startsOn, -1);
  }
  return periods;
}

export type Period = RecordMeta &
  Span & {
    status: 'submitted' | 'approved';
    submittedAt: Date | null;
    submittedBy: string | null;
    approvedAt: Date | null;
    approvedBy: string | null;
  };

export type Line = RecordMeta & {
  periodId: string;
  caregiverId: string;
  engagement: 'employee' | 'contractor';
  visits: number;
  scheduledMinutes: number;
  actualMinutes: number;
  payableMinutes: number;
  payRateCents: number | null;
  payCents: number | null;
};
