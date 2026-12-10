import type { StatusTone } from '@parocare/ui';

import type { Data } from '../../records/api';

export type Period = Data<'/api/v1/timesheets'>[number];
export type PeriodDetail = Data<'/api/v1/timesheets/period'>;

export const STATUSES: Record<Period['status'], { label: string; tone: StatusTone }> = {
  open: { label: 'Open', tone: 'neutral' },
  submitted: { label: 'Submitted', tone: 'info' },
  approved: { label: 'Approved', tone: 'success' },
};

/** A period's address in the app: 2026-01-05_2026-01-18. */
export const spanOf = (period: { startsOn: string; endsOn: string }) =>
  `${period.startsOn}_${period.endsOn}`;
