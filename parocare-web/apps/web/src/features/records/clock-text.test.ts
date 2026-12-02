import { describe, expect, it } from 'vitest';

import { addDays, dayLabel, timeRange, toMinutes } from './clock-text';

describe('clock text', () => {
  it('reads an end before the start as the next day', () => {
    expect(toMinutes('09:00', '11:00')).toEqual({ startMinute: 540, endMinute: 660 });
    expect(toMinutes('23:00', '06:00')).toEqual({ startMinute: 1380, endMinute: 1800 });
    expect(toMinutes('22:00', '00:00')).toEqual({ startMinute: 1320, endMinute: 1440 });
    expect(toMinutes('08:00', '08:00')).toEqual({ startMinute: 480, endMinute: 1920 });
  });

  it('shows overnight visits plainly', () => {
    expect(timeRange({ startMinute: 1380, endMinute: 1800 })).toBe('23:00–06:00 (next day)');
    expect(timeRange({ startMinute: 1320, endMinute: 1440 })).toBe('22:00–00:00');
  });

  it('counts dates without a timezone', () => {
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayLabel('2026-02-02')).toMatch(/Mon/);
  });
});
