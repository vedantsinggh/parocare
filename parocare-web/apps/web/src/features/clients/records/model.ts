import type { StatusTone } from '@parocare/ui';

import type { Data } from '../../records/api';

export type Client = Data<'/api/v1/clients/{id}'>;
export type ClientSummary = Data<'/api/v1/clients'>[number];
export type Contact = Data<'/api/v1/clients/{id}/contacts'>[number];
export type Location = Data<'/api/v1/clients/{id}/locations'>[number];
export type Requirements = Data<'/api/v1/clients/{id}/requirements'>;
export type StatusChange = Data<'/api/v1/clients/{id}/status-history'>[number];
export type AffectedVisit = Data<'/api/v1/clients/{id}/status-impact'>[number];

export const STATUSES: Record<Client['status'], { label: string; tone: StatusTone }> = {
  inquiry: { label: 'Inquiry', tone: 'info' },
  active: { label: 'Active', tone: 'success' },
  on_hold: { label: 'On hold', tone: 'warning' },
  hospitalized: { label: 'Hospitalized', tone: 'error' },
  discharged: { label: 'Discharged', tone: 'neutral' },
};

export const statusOptions = Object.entries(STATUSES).map(([value, { label }]) => ({
  value,
  label,
}));
