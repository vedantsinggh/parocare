import { describe, expect, it } from 'vitest';

import { moduleLabel, permissionLabel } from './labels';

describe('permission labels', () => {
  it('reads as plain language', () => {
    expect(permissionLabel('caregivers.timeOff.approve')).toBe('Time off: approve');
    expect(permissionLabel('clients.records.changeStatus')).toBe('Records: change status');
    expect(moduleLabel('selfService')).toBe('Caregiver, own records only');
  });
});
