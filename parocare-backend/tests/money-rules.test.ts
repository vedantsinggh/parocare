import { describe, expect, it } from 'vitest';

import { billedMinutes } from '../src/modules/billing/domain/billing.js';
import { periodOf, recentPeriods } from '../src/modules/timesheets/domain/period.js';
import { centsFor, sumCents } from '../src/shared/money.js';

const anchor = '2026-01-05';

describe('pay periods', () => {
  it.each([
    ['weekly', '2026-01-05', '2026-01-05', '2026-01-11'],
    ['weekly', '2026-01-11', '2026-01-05', '2026-01-11'],
    ['biweekly', '2026-01-18', '2026-01-05', '2026-01-18'],
    ['biweekly', '2026-01-19', '2026-01-19', '2026-02-01'],
    ['biweekly', '2026-01-04', '2025-12-22', '2026-01-04'],
    ['semimonthly', '2026-02-15', '2026-02-01', '2026-02-15'],
    ['semimonthly', '2026-02-16', '2026-02-16', '2026-02-28'],
    ['semimonthly', '2028-02-20', '2028-02-16', '2028-02-29'],
    ['semimonthly', '2026-12-31', '2026-12-16', '2026-12-31'],
  ] as const)('puts %s %s in %s to %s', (kind, date, startsOn, endsOn) => {
    expect(periodOf(date, kind, anchor)).toEqual({ startsOn, endsOn });
  });

  it('lists periods back to back without gaps', () => {
    for (const kind of ['weekly', 'biweekly', 'semimonthly'] as const) {
      const periods = recentPeriods('2026-12-06', kind, anchor, 30);
      for (const [index, period] of periods.slice(1).entries()) {
        const next = new Date(`${period.endsOn}T00:00:00Z`);
        next.setUTCDate(next.getUTCDate() + 1);
        expect(next.toISOString().slice(0, 10)).toBe(periods[index]?.startsOn);
      }
    }
  });
});

describe('billing arithmetic', () => {
  it.each([
    [{ minimumMinutes: null, roundingMinutes: null }, 47, 47],
    [{ minimumMinutes: null, roundingMinutes: 15 }, 47, 60],
    [{ minimumMinutes: null, roundingMinutes: 15 }, 45, 45],
    [{ minimumMinutes: 60, roundingMinutes: 15 }, 20, 60],
    [{ minimumMinutes: 60, roundingMinutes: null }, 0, 0],
  ])('bills %o for %i minutes as %i', (agreement, minutes, expected) => {
    expect(billedMinutes(agreement, minutes)).toBe(expected);
  });

  it('works in whole cents and stays unknown without a rate', () => {
    expect(centsFor(90, 3000)).toBe(4500);
    expect(centsFor(1, 3333)).toBe(56);
    expect(centsFor(60, null)).toBeNull();
    expect(sumCents([100, 250])).toBe(350);
    expect(sumCents([100, null])).toBeNull();
  });
});
