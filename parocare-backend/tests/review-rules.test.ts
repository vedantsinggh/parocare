import { describe, expect, it } from 'vitest';

import {
  findExceptions,
  outcomeOf,
  type Review,
} from '../src/modules/verification/domain/review.js';

const at = (time: string) => new Date(`2026-02-02T${time}:00Z`);
const planned = {
  start: at('09:00'),
  end: at('11:00'),
  assigned: true,
  status: 'completed' as const,
};
const clock = (...times: Array<string | null>) =>
  times.flatMap((time, index) =>
    time ? [{ type: index === 0 ? ('in' as const) : ('out' as const), occurredAt: at(time) }] : [],
  );
const later = at('23:00');
const codes = (events = clock('09:00', '11:00'), over = {}, now = later, tolerance = 15) =>
  findExceptions({ ...planned, ...over }, events, now, tolerance).map((item) => item.code);

describe('visit exceptions', () => {
  it.each([
    ['on time', clock('09:05', '10:55'), []],
    ['late by the tolerance exactly', clock('09:15', '11:00'), []],
    ['late by a minute more', clock('09:16', '11:00'), ['lateStart']],
    ['early by a minute more', clock('09:00', '10:44'), ['earlyFinish']],
    ['a little late and a little early, so short', clock('09:12', '10:55'), ['short']],
    ['late, and too early', clock('09:12', '10:40'), ['earlyFinish']],
    ['much longer', clock('08:30', '11:30'), ['long']],
    ['never clocked in', clock(null), ['missed']],
    ['never clocked out', clock('09:00'), ['missingClockOut']],
    ['late and never clocked out', clock('09:30'), ['lateStart', 'missingClockOut']],
  ])('judges a visit %s', (_name, events, expected) => {
    expect(codes(events)).toEqual(expected);
  });

  it('says nothing until the visit has ended, or about a cancelled one', () => {
    expect(codes(clock(null), {}, at('10:59'))).toEqual([]);
    expect(codes(clock(null), { status: 'cancelled' })).toEqual([]);
  });

  it('waits out the tolerance before calling a clock-out missing', () => {
    expect(codes(clock('09:00'), {}, at('11:15'))).toEqual([]);
    expect(codes(clock('09:00'), {}, at('11:16'))).toEqual(['missingClockOut']);
  });

  it('names an open visit that nobody covered', () => {
    expect(codes(clock(null), { assigned: false })).toEqual(['notCovered']);
  });

  it('uses the agency tolerance', () => {
    expect(codes(clock('09:20', '11:00'), {}, later, 30)).toEqual([]);
    expect(codes(clock('09:01', '11:00'), {}, later, 0)).toEqual(['lateStart']);
  });
});

describe('visit outcome', () => {
  const review = (action: Review['action'], minutes: number, start?: string, end?: string) =>
    ({
      action,
      reason: 'x',
      actualStart: start ? at(start) : null,
      actualEnd: end ? at(end) : null,
      createdAt: new Date(Date.UTC(2026, 1, 3, 0, minutes)),
    }) as Review;
  const outcome = (events = clock('09:00', '11:00'), reviews: Review[] = [], now = later) =>
    outcomeOf(planned, events, reviews, now, 15);

  it('counts clean clocked time', () => {
    expect(outcome()).toMatchObject({ state: 'clean', actualMinutes: 120 });
    expect(outcome(clock('09:00'), [], at('11:05'))).toMatchObject({
      state: 'pending',
      actualMinutes: null,
    });
  });

  it('holds back an exception until someone decides', () => {
    expect(outcome(clock('09:00'))).toMatchObject({ state: 'needsReview', actualMinutes: null });
  });

  it('takes the latest decision, keeping the exceptions visible', () => {
    const corrected = outcome(clock('09:00'), [
      { ...review('corrected', 1, '09:00', '11:00'), seq: 2 },
      { ...review('corrected', 1, '09:00', '10:30'), seq: 1 },
    ]);
    expect(corrected).toMatchObject({
      state: 'reviewed',
      actualMinutes: 120,
      exceptions: [{ code: 'missingClockOut' }],
    });
    expect(outcome(clock(null), [review('notWorked', 1)])).toMatchObject({ actualMinutes: 0 });
    expect(outcome(clock('09:30', '11:00'), [review('accepted', 1)])).toMatchObject({
      state: 'reviewed',
      actualMinutes: 90,
    });
  });

  it('counts real elapsed time across a clock change', () => {
    // 01:30 to 03:30 local on the night BC springs forward is one hour.
    const night = {
      ...planned,
      start: new Date('2026-03-08T09:30:00Z'),
      end: new Date('2026-03-08T10:30:00Z'),
    };
    const worked = outcomeOf(
      night,
      [
        { type: 'in', occurredAt: night.start },
        { type: 'out', occurredAt: night.end },
      ],
      [],
      later,
      15,
    );
    expect(worked.actualMinutes).toBe(60);
  });
});
