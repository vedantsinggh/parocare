import { and, eq, type SQL } from 'drizzle-orm';

import type {
  IdempotencyScope,
  IdempotencyStore,
  StoredResponse,
} from '../shared/idempotency/idempotency.js';
import { idempotencyKeysTable as keys } from './platform.tables.js';
import type { DatabaseContext } from './transaction.js';

function matching(scope: IdempotencyScope): SQL | undefined {
  return and(
    eq(keys.tenantId, scope.tenantId),
    eq(keys.actorId, scope.actorId),
    eq(keys.key, scope.key),
  );
}

export class DrizzleIdempotencyStore implements IdempotencyStore {
  constructor(private readonly database: DatabaseContext) {}

  async claim(scope: IdempotencyScope, requestHash: string, at: Date): Promise<boolean> {
    const rows = await this.database
      .current()
      .insert(keys)
      .values({ ...scope, requestHash, createdAt: at })
      .onConflictDoNothing()
      .returning({ key: keys.key });
    return rows.length === 1;
  }

  async complete(scope: IdempotencyScope, response: StoredResponse): Promise<void> {
    await this.database
      .current()
      .update(keys)
      .set({ statusCode: response.statusCode, responseBody: response.body })
      .where(matching(scope));
  }

  async find(
    scope: IdempotencyScope,
  ): Promise<{ requestHash: string; response: StoredResponse | null } | null> {
    const rows = await this.database.current().select().from(keys).where(matching(scope)).limit(1);
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      requestHash: row.requestHash,
      response:
        row.statusCode === null ? null : { statusCode: row.statusCode, body: row.responseBody },
    };
  }
}
