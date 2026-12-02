import { describe, expect, it } from 'vitest';

import { toInstant, toWall, wallText } from '../src/shared/time/zoned.js';

const bc = 'America/Vancouver';

describe('agency time', () => {
  it.each([
    ['2026-01-15T20:00Z', '2026-01-15 12:00'],
    ['2026-07-15T20:00Z', '2026-07-15 13:00'],
    // BC stopped changing its clocks: no return to standard time in November 2026.
    ['2026-12-15T20:00Z', '2026-12-15 13:00'],
    ['2027-01-15T20:00Z', '2027-01-15 13:00'],
  ])('reads %s in BC as %s', (instant, expected) => {
    expect(wallText(bc, new Date(instant))).toBe(expected);
  });

  it.each([bc, 'America/Toronto', 'UTC', 'Australia/Lord_Howe', 'Asia/Kolkata'])(
    'round-trips every hour of 2026 in %s',
    (zone) => {
      for (let ms = Date.UTC(2026, 0, 1); ms < Date.UTC(2027, 0, 1); ms += 3_600_000) {
        const wall = toWall(zone, new Date(ms));
        const back = toInstant(zone, wall);
        // A repeated hour may resolve to its first occurrence, never to another wall time.
        expect(toWall(zone, back)).toEqual(wall);
        expect(ms - back.getTime()).toBeGreaterThanOrEqual(0);
        expect(ms - back.getTime()).toBeLessThanOrEqual(3_600_000);
      }
    },
  );

  it('moves a skipped time forward', () => {
    const skipped = toInstant(bc, { date: '2026-03-08', minute: 150 });
    expect(wallText(bc, skipped)).toBe('2026-03-08 03:30');
  });

  it('runs minutes past midnight into the next day', () => {
    const instant = toInstant('UTC', { date: '2026-01-31', minute: 1500 });
    expect(instant.toISOString()).toBe('2026-02-01T01:00:00.000Z');
  });
});
