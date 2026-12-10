import { describe, expect, it } from 'vitest';

import { fromForm, settingsSchema, toForm } from './form-values';

const stored = {
  name: 'Pacific Home Care',
  timezone: 'America/Vancouver',
  opsEmail: null,
  offerDeadlineMinutes: null,
  visitToleranceMinutes: 15,
  timesheetPeriod: 'biweekly' as const,
  timesheetAnchor: '2026-01-05',
};

describe('settings form', () => {
  it('keeps unset values blank in both directions', () => {
    const form = toForm(stored);
    expect(form).toMatchObject({ opsEmail: '', offerDeadlineHours: '' });
    expect(fromForm(settingsSchema.parse(form))).toEqual(stored);
  });

  it('converts hours to minutes', () => {
    expect(fromForm({ ...toForm(stored), offerDeadlineHours: '1.5' }).offerDeadlineMinutes).toBe(
      90,
    );
    expect(toForm({ ...stored, offerDeadlineMinutes: 90 }).offerDeadlineHours).toBe('1.5');
  });

  it.each(['0', '0.1', '169', '-1', 'soon', '1.001'])('rejects %s hours', (hours) => {
    const result = settingsSchema.safeParse({ ...toForm(stored), offerDeadlineHours: hours });
    expect(result.success).toBe(false);
  });

  it('needs a Monday to count pay periods from', () => {
    expect(
      settingsSchema.safeParse({ ...toForm(stored), timesheetAnchor: '2026-01-06' }).success,
    ).toBe(false);
    expect(
      settingsSchema.safeParse({ ...toForm(stored), timesheetAnchor: '2026-01-12' }).success,
    ).toBe(true);
  });
});
