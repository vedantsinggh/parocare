import type { RecordMeta } from '../../../shared/persistence/record-store.js';

/** Evidence of when someone arrived or left. Never edited; corrections are added beside it. */
export type ClockEvent = RecordMeta & {
  visitId: string;
  caregiverId: string;
  type: 'in' | 'out';
  occurredAt: Date;
  scheduledDate: string;
  scheduledStartMinute: number;
  scheduledEndMinute: number;
};

export type VisitNote = RecordMeta & {
  visitId: string;
  caregiverId: string | null;
  body: string;
};
