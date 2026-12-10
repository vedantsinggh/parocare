import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export const SEVERITIES = ['low', 'medium', 'high'] as const;
export const ENTRY_KINDS = [
  'created',
  'note',
  'action',
  'severity',
  'owner',
  'resolved',
  'reopened',
] as const;

/** A complaint or incident to follow up. Not an emergency system. */
export type Incident = RecordMeta & {
  number: number;
  summary: string;
  description: string | null;
  severity: (typeof SEVERITIES)[number];
  status: 'open' | 'resolved';
  ownerId: string | null;
  clientId: string | null;
  caregiverId: string | null;
  visitId: string | null;
  resolution: string | null;
  resolvedAt: Date | null;
  resolvedBy: string | null;
};

/** The timeline. Entries are only ever added. */
export type Entry = RecordMeta & {
  incidentId: string;
  kind: (typeof ENTRY_KINDS)[number];
  body: string;
  seq?: number;
};
