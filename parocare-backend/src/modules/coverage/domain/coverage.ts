import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export const OFFER_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'expired',
  'confirmed',
  'withdrawn',
] as const;

export type CallOff = RecordMeta & { visitId: string; caregiverId: string; reason: string };

export type Offer = RecordMeta & {
  visitId: string;
  caregiverId: string;
  message: string | null;
  deadlineAt: Date;
  status: (typeof OFFER_STATUSES)[number];
  respondedAt: Date | null;
  closedReason: string | null;
};

/** Pending past its deadline counts as expired even before the timer has run. */
export function effectiveStatus(
  offer: Pick<Offer, 'status' | 'deadlineAt'>,
  now: Date,
): Offer['status'] {
  return offer.status === 'pending' && offer.deadlineAt <= now ? 'expired' : offer.status;
}

export function isLive(offer: Offer, now: Date): boolean {
  const status = effectiveStatus(offer, now);
  return status === 'pending' || status === 'accepted';
}
