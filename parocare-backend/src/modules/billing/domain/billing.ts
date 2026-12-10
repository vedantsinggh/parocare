import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export type Agreement = RecordMeta & {
  clientId: string;
  /** Bill what was worked, or what was scheduled. */
  basis: 'actual' | 'scheduled';
  /** Per hour. Blank until agreed: hours are still drafted, without amounts. */
  rateCents: number | null;
  minimumMinutes: number | null;
  /** Round each visit up to a multiple of this. */
  roundingMinutes: number | null;
  taxBasisPoints: number | null;
  startsOn: string;
  endsOn: string | null;
  notes: string | null;
};

export type Draft = RecordMeta & {
  number: number;
  clientId: string;
  startsOn: string;
  endsOn: string;
  status: 'draft' | 'ready' | 'void';
  billableMinutes: number;
  subtotalCents: number | null;
  taxCents: number | null;
  totalCents: number | null;
  voidReason: string | null;
};

export type DraftLine = RecordMeta & {
  draftId: string;
  visitId: string;
  date: string;
  actualMinutes: number | null;
  billedMinutes: number;
  rateCents: number | null;
  amountCents: number | null;
  live: boolean;
};

/** Minutes to bill for one visit under an agreement. */
export function billedMinutes(
  agreement: Pick<Agreement, 'minimumMinutes' | 'roundingMinutes'>,
  minutes: number,
): number {
  if (minutes <= 0) {
    return 0;
  }
  const rounded = agreement.roundingMinutes
    ? Math.ceil(minutes / agreement.roundingMinutes) * agreement.roundingMinutes
    : minutes;
  return Math.max(rounded, agreement.minimumMinutes ?? 0);
}
