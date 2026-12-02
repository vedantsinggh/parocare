export const DELIVERY_STATUSES = ['pending', 'sent', 'failed', 'cancelled'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

const MINUTE = 60_000;
/** Waits between attempts. The first send plus these makes five attempts. */
export const RETRY_DELAYS_MS = [MINUTE, 5 * MINUTE, 30 * MINUTE, 120 * MINUTE] as const;

export type Delivery = {
  id: string;
  tenantId: string;
  userId: string;
  kind: string;
  notificationId: string | null;
  status: DeliveryStatus;
  attempts: number;
  lastError: string | null;
  /** Email could not reach the person, so someone should phone them. */
  needsFollowUp: boolean;
  followedUpAt: Date | null;
  followedUpBy: string | null;
  followUpNote: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export function newDelivery(
  input: Pick<Delivery, 'id' | 'tenantId' | 'userId' | 'kind' | 'notificationId'>,
  now: Date,
): Delivery {
  return {
    ...input,
    status: 'pending',
    attempts: 0,
    lastError: null,
    needsFollowUp: false,
    followedUpAt: null,
    followedUpBy: null,
    followUpNote: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function sent(delivery: Delivery, now: Date): Delivery {
  return {
    ...delivery,
    status: 'sent',
    attempts: delivery.attempts + 1,
    lastError: null,
    updatedAt: now,
  };
}

/** Records a failure and says how long to wait, or flags it once attempts run out. */
export function failedAttempt(
  delivery: Delivery,
  error: string,
  now: Date,
): { delivery: Delivery; retryInMs: number | null } {
  const attempts = delivery.attempts + 1;
  const retryInMs = RETRY_DELAYS_MS[attempts - 1] ?? null;
  return {
    retryInMs,
    delivery: {
      ...delivery,
      attempts,
      lastError: error.slice(0, 500),
      status: retryInMs === null ? 'failed' : 'pending',
      needsFollowUp: retryInMs === null,
      updatedAt: now,
    },
  };
}
