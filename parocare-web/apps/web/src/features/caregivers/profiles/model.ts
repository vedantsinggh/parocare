import type { StatusTone } from '@parocare/ui';

import type { Data } from '../../records/api';

export type Caregiver = Data<'/api/v1/caregivers/{id}'>;
export type CaregiverSummary = Data<'/api/v1/caregivers'>[number];
export type Engagement = Data<'/api/v1/caregivers/{id}/engagements'>[number];
export type CredentialType = Data<'/api/v1/credential-types'>[number];
export type Credential = Data<'/api/v1/caregivers/{id}/credentials'>[number];
export type Availability = Data<'/api/v1/caregivers/{id}/availability'>;
export type TimeOff = Data<'/api/v1/time-off'>[number];
export type AffectedVisit = Data<'/api/v1/time-off/{id}/impact'>[number];

type Badge = { label: string; tone: StatusTone };

export const STATUSES: Record<Caregiver['status'], Badge> = {
  active: { label: 'Active', tone: 'success' },
  inactive: { label: 'Inactive', tone: 'neutral' },
};

export const CREDENTIAL_STATUSES: Record<Credential['status'], Badge> = {
  valid: { label: 'Valid', tone: 'success' },
  expiring: { label: 'Expiring', tone: 'warning' },
  expired: { label: 'Expired', tone: 'error' },
  notYetValid: { label: 'Not yet valid', tone: 'info' },
};

export const TIME_OFF_STATUSES: Record<TimeOff['status'], Badge> = {
  pending: { label: 'Pending', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  declined: { label: 'Declined', tone: 'neutral' },
};

export const ENGAGEMENTS: Record<Engagement['type'], string> = {
  employee: 'Employee',
  contractor: 'Contractor',
};

export function hours(minutes: number | null): string {
  return minutes === null ? '—' : `${minutes / 60}`;
}

export function credentialSummary(summary: CaregiverSummary['credentials']): Badge | null {
  if (!summary) {
    return null;
  }
  if (summary.missingMandatory) {
    return { label: `${summary.missingMandatory} required missing`, tone: 'error' };
  }
  if (summary.expired) {
    return { label: `${summary.expired} expired`, tone: 'error' };
  }
  if (summary.expiring) {
    return { label: `${summary.expiring} expiring`, tone: 'warning' };
  }
  return { label: 'Nothing due', tone: 'success' };
}
