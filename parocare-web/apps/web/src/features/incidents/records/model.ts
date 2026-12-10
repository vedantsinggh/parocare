import type { StatusTone } from '@parocare/ui';

import type { Data } from '../../records/api';

export type Incident = Data<'/api/v1/incidents'>[number];
export type IncidentDetail = Data<'/api/v1/incidents/{id}'>;
export type Entry = IncidentDetail['timeline'][number];

export const SEVERITIES: Record<Incident['severity'], { label: string; tone: StatusTone }> = {
  low: { label: 'Low', tone: 'neutral' },
  medium: { label: 'Medium', tone: 'warning' },
  high: { label: 'High', tone: 'error' },
};

export const STATUSES: Record<Incident['status'], { label: string; tone: StatusTone }> = {
  open: { label: 'Open', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'success' },
};

export const KINDS: Record<Entry['kind'], string> = {
  created: 'Reported',
  note: 'Note',
  action: 'Action taken',
  severity: 'Severity changed',
  owner: 'Owner changed',
  resolved: 'Resolved',
  reopened: 'Reopened',
};

export const incidentNumber = (incident: { number: number }) => `INC-${incident.number}`;
