import type { Clock } from '../clock/clock.js';
import { IdempotencyKeyReuseError } from '../errors/domain-error.js';
import type { UnitOfWork } from '../persistence/unit-of-work.js';

export type IdempotencyScope = {
  tenantId: string;
  actorId: string;
  key: string;
};

export type StoredResponse = {
  statusCode: number;
  body: unknown;
};

export interface IdempotencyStore {
  /**
   * Reserves the key. Returns false if it is already taken. A concurrent claim of the same key
   * waits until the first unit of work commits or rolls back.
   */
  claim(scope: IdempotencyScope, requestHash: string, at: Date): Promise<boolean>;
  complete(scope: IdempotencyScope, response: StoredResponse): Promise<void>;
  find(
    scope: IdempotencyScope,
  ): Promise<{ requestHash: string; response: StoredResponse | null } | null>;
}

export class IdempotencyService {
  constructor(
    private readonly store: IdempotencyStore,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** The key and the work commit together, so a failed request can be retried with the same key. */
  execute(
    scope: IdempotencyScope,
    requestHash: string,
    work: () => Promise<StoredResponse>,
  ): Promise<StoredResponse & { replayed: boolean }> {
    return this.unitOfWork.run(async () => {
      if (await this.store.claim(scope, requestHash, this.clock.now())) {
        const response = await work();
        await this.store.complete(scope, response);
        return { ...response, replayed: false };
      }
      const existing = await this.store.find(scope);
      if (!existing?.response || existing.requestHash !== requestHash) {
        throw new IdempotencyKeyReuseError();
      }
      return { ...existing.response, replayed: true };
    });
  }
}
