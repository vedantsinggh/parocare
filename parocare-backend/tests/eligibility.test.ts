import { describe, expect, it } from 'vitest';

import { credentialStatus } from '../src/shared/eligibility/credentials.js';
import {
  checkEligibility,
  type EligibilityInput,
  type FindingCode,
} from '../src/shared/eligibility/policy.js';

// 2026-03-02 is a Monday.
const monday = '2026-03-02';
const firstAid = { typeId: 'first-aid', name: 'First Aid' };
const nineToFive = (weekday: number) => ({ weekday, startMinute: 540, endMinute: 1020 });

type Overrides = {
  visit?: Partial<EligibilityInput['visit']>;
  client?: Partial<EligibilityInput['client']>;
  caregiver?: Partial<EligibilityInput['caregiver']>;
  agencyCredentials?: EligibilityInput['agencyCredentials'];
};

function check(overrides: Overrides = {}) {
  return checkEligibility({
    visit: { date: monday, startMinute: 600, endMinute: 720, ...overrides.visit },
    client: {
      requiredCredentials: [firstAid],
      requiredSkills: [],
      excludedCaregiverIds: [],
      ...overrides.client,
    },
    agencyCredentials: overrides.agencyCredentials ?? [],
    caregiver: {
      id: 'carer',
      active: true,
      skills: [],
      engagements: [{ startsOn: '2026-01-01', endsOn: null }],
      credentials: [{ typeId: 'first-aid', issuedOn: null, expiresOn: '2027-01-01' }],
      weekly: [1, 2].map(nineToFive),
      exceptions: [],
      approvedTimeOff: [],
      preferredWeeklyMinutes: null,
      scheduledWeeklyMinutes: 0,
      otherVisits: [],
      ...overrides.caregiver,
    },
  });
}

const credential = (expiresOn: string) => ({ typeId: 'first-aid', issuedOn: null, expiresOn });

const cases: Array<[string, Overrides, 'eligible' | 'warning' | 'blocked', FindingCode[]]> = [
  ['a qualified, available caregiver', {}, 'eligible', []],
  ['an inactive caregiver', { caregiver: { active: false } }, 'blocked', ['inactive']],
  [
    'an engagement that ended the day before',
    { caregiver: { engagements: [{ startsOn: '2026-01-01', endsOn: '2026-03-01' }] } },
    'blocked',
    ['notEngaged'],
  ],
  [
    'an excluded caregiver',
    { client: { excludedCaregiverIds: ['carer'] } },
    'blocked',
    ['excluded'],
  ],
  [
    'an overlapping visit',
    { caregiver: { otherVisits: [{ date: monday, startMinute: 660, endMinute: 780 }] } },
    'blocked',
    ['doubleBooked', 'travelUnknown'],
  ],
  [
    'a visit that starts as another ends',
    { caregiver: { otherVisits: [{ date: monday, startMinute: 720, endMinute: 780 }] } },
    'warning',
    ['travelUnknown'],
  ],
  [
    'approved time off',
    { caregiver: { approvedTimeOff: [{ startsOn: monday, endsOn: monday }] } },
    'blocked',
    ['timeOff'],
  ],
  ['a time outside the weekly pattern', { visit: { endMinute: 1080 } }, 'blocked', ['unavailable']],
  [
    'a dated unavailability',
    {
      caregiver: {
        exceptions: [{ date: monday, startMinute: 0, endMinute: 1440, available: false }],
      },
    },
    'blocked',
    ['unavailable'],
  ],
  [
    'extra availability outside the pattern',
    {
      visit: { startMinute: 1020, endMinute: 1080 },
      caregiver: {
        exceptions: [{ date: monday, startMinute: 1020, endMinute: 1200, available: true }],
      },
    },
    'eligible',
    [],
  ],
  ['no recorded availability', { caregiver: { weekly: [] } }, 'warning', ['availabilityUnknown']],
  [
    'a missing required credential',
    { caregiver: { credentials: [] } },
    'blocked',
    ['credentialMissing'],
  ],
  [
    'a credential expiring on the visit date',
    { caregiver: { credentials: [credential(monday)] } },
    'eligible',
    [],
  ],
  [
    'a credential that expired the day before (acceptance scenario D)',
    { caregiver: { credentials: [credential('2026-03-01')] } },
    'blocked',
    ['credentialExpired'],
  ],
  [
    'a renewal beside an expired credential',
    { caregiver: { credentials: [credential('2025-01-01'), credential('2027-01-01')] } },
    'eligible',
    [],
  ],
  [
    'a credential the whole agency requires',
    { agencyCredentials: [{ typeId: 'record-check', name: 'Record check' }] },
    'blocked',
    ['credentialMissing'],
  ],
  ['a missing skill', { client: { requiredSkills: ['Lifting'] } }, 'warning', ['skillMissing']],
  [
    'a skill written in another case',
    { client: { requiredSkills: ['Lifting'] }, caregiver: { skills: ['lifting'] } },
    'eligible',
    [],
  ],
  [
    'hours above the preferred target',
    { caregiver: { preferredWeeklyMinutes: 600, scheduledWeeklyMinutes: 540 } },
    'warning',
    ['abovePreferredHours'],
  ],
  [
    'an overnight visit available on both days',
    {
      visit: { startMinute: 1380, endMinute: 1500 },
      caregiver: {
        weekly: [
          { weekday: 1, startMinute: 1320, endMinute: 1440 },
          { weekday: 2, startMinute: 0, endMinute: 120 },
        ],
      },
    },
    'eligible',
    [],
  ],
  [
    'an overnight visit past the credential expiry',
    {
      visit: { startMinute: 1380, endMinute: 1500 },
      caregiver: { weekly: [], credentials: [credential(monday)] },
    },
    'blocked',
    ['availabilityUnknown', 'credentialExpired'],
  ],
];

describe('eligibility', () => {
  it.each(cases)('judges %s', (_name, overrides, outcome, codes) => {
    const result = check(overrides);

    expect(result.findings.map((finding) => finding.code)).toEqual(codes);
    expect(result.outcome).toBe(outcome);
  });

  it('explains findings in plain language, without scores', () => {
    const [finding] = check({ caregiver: { credentials: [] } }).findings;

    expect(finding?.message).toBe('First Aid is required and not recorded');
  });

  it('reports credential status by date', () => {
    const status = (expiresOn: string | null) =>
      credentialStatus({ issuedOn: null, expiresOn }, monday);

    expect(status(null)).toBe('valid');
    expect(status('2026-03-01')).toBe('expired');
    expect(status(monday)).toBe('expiring');
    expect(status('2026-04-01')).toBe('expiring');
    expect(status('2026-04-02')).toBe('valid');
  });
});
