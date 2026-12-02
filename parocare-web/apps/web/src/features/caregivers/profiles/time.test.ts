import { describe, expect, it } from 'vitest';

import { fromRows, toRows, toTime } from './time';

describe('availability times', () => {
  it('writes the end of a day as midnight and reads it back', () => {
    expect(toTime(1440)).toBe('00:00');
    const stored = {
      version: 1,
      weekly: [{ weekday: 1, startMinute: 1320, endMinute: 1440 }],
      exceptions: [],
    };

    const rows = toRows(stored);

    expect(rows.weekly).toEqual([{ weekday: 1, start: '22:00', end: '00:00' }]);
    expect(fromRows(rows.weekly, rows.exceptions)?.weekly).toEqual(stored.weekly);
  });

  it('refuses a range that is incomplete or backwards', () => {
    expect(fromRows([{ weekday: 1, start: '17:00', end: '09:00' }], [])).toBeNull();
    expect(fromRows([{ weekday: 1, start: '', end: '09:00' }], [])).toBeNull();
    expect(fromRows([], [{ date: '', available: false, start: '09:00', end: '10:00' }])).toBeNull();
  });
});
