import { describe, expect, it } from 'vitest';

import { rowsFor, toneOf, type Visit } from './model';

const visit = (over: Partial<Visit>) =>
  ({
    id: '1',
    clientId: 'c',
    clientName: 'Margaret',
    caregiverId: 'a',
    caregiverName: 'Asha',
    status: 'scheduled',
    problems: [],
    ...over,
  }) as Visit;

const problem = [{ code: 'timeOff', message: 'x' }];

describe('week rows', () => {
  it('names the state of a visit, worst first', () => {
    expect(toneOf(visit({}))).toBe('assigned');
    expect(toneOf(visit({ caregiverId: null }))).toBe('open');
    expect(toneOf(visit({ caregiverId: null, problems: problem }))).toBe('problem');
    expect(toneOf(visit({ status: 'cancelled', problems: problem }))).toBe('cancelled');
    expect(toneOf(visit({ status: 'completed' }))).toBe('done');
  });

  it('puts open shifts first in the caregiver view', () => {
    const rows = rowsFor('caregiver', [
      visit({}),
      visit({ id: '2', caregiverId: null, caregiverName: null }),
    ]);
    expect(rows.map((row) => row.label)).toEqual(['Open shifts', 'Asha']);
  });

  it('keeps a problem visit with no caregiver in the open list', () => {
    const broken = visit({ caregiverId: null, problems: problem });
    expect(rowsFor('open', [broken, visit({ id: '2' })])).toHaveLength(1);
    expect(rowsFor('open', [visit({ status: 'cancelled', caregiverId: null })])).toEqual([]);
  });
});
