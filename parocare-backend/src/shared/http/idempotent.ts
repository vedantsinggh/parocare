import { createHmac } from 'node:crypto';

import type { FastifyReply, FastifyRequest } from 'fastify';

import { IDEMPOTENCY_KEY_PATTERN } from '../../config/constants.js';
import { AuthenticationError, ValidationError } from '../errors/domain-error.js';
import type { IdempotencyService } from '../idempotency/idempotency.js';

export type Idempotent = <T>(
  request: FastifyRequest,
  reply: FastifyReply,
  statusCode: number,
  work: () => Promise<T>,
) => Promise<T>;

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}

/**
 * Honors an optional Idempotency-Key header. The request fingerprint is an HMAC because
 * bodies can hold secrets that a plain hash would expose to guessing.
 */
export function createIdempotent(service: IdempotencyService, secret: string): Idempotent {
  return async <T>(
    request: FastifyRequest,
    reply: FastifyReply,
    statusCode: number,
    work: () => Promise<T>,
  ): Promise<T> => {
    const key = request.headers['idempotency-key'];
    if (key === undefined) {
      reply.code(statusCode);
      return work();
    }
    if (typeof key !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(key)) {
      throw new ValidationError('Idempotency-Key must be 8 to 128 letters, digits, _ or -');
    }
    if (!request.actor) {
      throw new AuthenticationError();
    }
    const fingerprint = createHmac('sha256', secret)
      .update(canonicalJson([request.method, request.url, request.body ?? null]))
      .digest('hex');
    const result = await service.execute(
      { tenantId: request.actor.tenantId, actorId: request.actor.actorId, key },
      fingerprint,
      async () => ({ statusCode, body: await work() }),
    );
    if (result.replayed) {
      reply.header('idempotent-replayed', 'true');
    }
    reply.code(result.statusCode);
    return result.body as T;
  };
}
