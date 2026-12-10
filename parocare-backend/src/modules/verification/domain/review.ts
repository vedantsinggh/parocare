import type { RecordMeta } from '../../../shared/persistence/record-store.js';
import type { ClockEvent } from './clock-event.js';

export const REVIEW_ACTIONS = ['accepted', 'corrected', 'notWorked'] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

/** An office decision about what really happened. The latest one counts. */
export type Review = RecordMeta & {
  visitId: string;
  caregiverId: string | null;
  action: ReviewAction;
  reason: string;
  actualStart: Date | null;
  actualEnd: Date | null;
  /** Order of recording, for decisions made in the same instant. */
  seq?: number;
};

export const EXCEPTION_CODES = [
  'notCovered',
  'missed',
  'missingClockOut',
  'lateStart',
  'earlyFinish',
  'short',
  'long',
] as const;
export type ExceptionCode = (typeof EXCEPTION_CODES)[number];

export type Exception = { code: ExceptionCode; message: string };

/** The visit as scheduled, in instants. */
export type Planned = {
  start: Date;
  end: Date;
  assigned: boolean;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
};

const MINUTE = 60_000;

function minutes(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / MINUTE);
}

/**
 * What a person should look at, from the schedule and the clock alone. Nothing here is
 * stored, so a different tolerance applies to every visit at once.
 */
export function findExceptions(
  planned: Planned,
  events: readonly Pick<ClockEvent, 'type' | 'occurredAt'>[],
  now: Date,
  tolerance: number,
): Exception[] {
  if (planned.status === 'cancelled' || now < planned.end) {
    return [];
  }
  const found: Exception[] = [];
  const clockIn = events.find((event) => event.type === 'in')?.occurredAt;
  const clockOut = events.find((event) => event.type === 'out')?.occurredAt;
  const scheduled = minutes(planned.start, planned.end);
  if (!planned.assigned && !clockIn) {
    return [{ code: 'notCovered', message: 'Nobody was assigned' }];
  }
  if (!clockIn) {
    return [{ code: 'missed', message: 'No clock-in' }];
  }
  const late = minutes(planned.start, clockIn);
  if (late > tolerance) {
    found.push({ code: 'lateStart', message: `Started ${late} min late` });
  }
  if (!clockOut) {
    if (minutes(planned.end, now) > tolerance) {
      found.push({ code: 'missingClockOut', message: 'No clock-out' });
    }
    return found;
  }
  const early = minutes(clockOut, planned.end);
  if (early > tolerance) {
    found.push({ code: 'earlyFinish', message: `Left ${early} min early` });
  }
  const actual = minutes(clockIn, clockOut);
  // Short means small lateness and early leaving that add up; each alone is named above.
  const explained = found.length > 0;
  if (actual < scheduled - tolerance && !explained) {
    found.push({ code: 'short', message: `${actual} of ${scheduled} min` });
  } else if (actual > scheduled + tolerance) {
    found.push({ code: 'long', message: `${actual} of ${scheduled} min` });
  }
  return found;
}

export type Outcome = {
  /** Minutes the office stands behind, or null while that is unknown. */
  actualMinutes: number | null;
  actualStart: Date | null;
  actualEnd: Date | null;
  state: 'pending' | 'clean' | 'needsReview' | 'reviewed';
  exceptions: Exception[];
  review: Review | null;
};

/** Combines the evidence with the latest decision about it. */
export function outcomeOf(
  planned: Planned,
  events: readonly Pick<ClockEvent, 'type' | 'occurredAt'>[],
  reviews: readonly Review[],
  now: Date,
  tolerance: number,
): Outcome {
  const exceptions = findExceptions(planned, events, now, tolerance);
  const review =
    [...reviews]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.seq ?? 0) - (b.seq ?? 0))
      .at(-1) ?? null;
  const clockIn = events.find((event) => event.type === 'in')?.occurredAt ?? null;
  const clockOut = events.find((event) => event.type === 'out')?.occurredAt ?? null;
  const span = (start: Date | null, end: Date | null) => ({
    actualStart: start,
    actualEnd: end,
    actualMinutes: start && end ? minutes(start, end) : null,
  });
  if (review?.action === 'notWorked') {
    return { ...span(null, null), actualMinutes: 0, state: 'reviewed', exceptions, review };
  }
  if (review?.action === 'corrected') {
    return { ...span(review.actualStart, review.actualEnd), state: 'reviewed', exceptions, review };
  }
  if (review?.action === 'accepted' && clockIn && clockOut) {
    return { ...span(clockIn, clockOut), state: 'reviewed', exceptions, review };
  }
  if (exceptions.length > 0) {
    return { ...span(clockIn, clockOut), state: 'needsReview', exceptions, review };
  }
  const finished = Boolean(clockIn && clockOut);
  return { ...span(clockIn, clockOut), state: finished ? 'clean' : 'pending', exceptions, review };
}
