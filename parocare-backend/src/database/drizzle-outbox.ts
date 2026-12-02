import { and, asc, eq, isNull, lte } from 'drizzle-orm';

import type { IdGenerator } from '../shared/ids/id-generator.js';
import type { DomainEvent, Outbox, OutboxEvent, OutboxQueue } from '../shared/outbox/outbox.js';
import { outboxEventsTable as events } from './platform.tables.js';
import type { DatabaseContext } from './transaction.js';

export class DrizzleOutbox implements Outbox, OutboxQueue {
  constructor(
    private readonly database: DatabaseContext,
    private readonly ids: IdGenerator,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    await this.database
      .current()
      .insert(events)
      .values({ ...event, id: this.ids.uuid(), availableAt: event.occurredAt });
  }

  async claimNext(now: Date): Promise<OutboxEvent | null> {
    const rows = await this.database
      .current()
      .select()
      .from(events)
      .where(and(isNull(events.processedAt), isNull(events.failedAt), lte(events.availableAt, now)))
      .orderBy(asc(events.availableAt), asc(events.occurredAt), asc(events.id))
      .limit(1)
      .for('update', { skipLocked: true });
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      tenantId: row.tenantId,
      type: row.type,
      payload: row.payload,
      occurredAt: row.occurredAt,
      attempts: row.attempts,
    };
  }

  async markProcessed(id: string, at: Date): Promise<void> {
    await this.set(id, { processedAt: at, lastError: null });
  }

  async markRetry(id: string, attempts: number, availableAt: Date, error: string): Promise<void> {
    await this.set(id, { attempts, availableAt, lastError: error });
  }

  async markFailed(id: string, attempts: number, at: Date, error: string): Promise<void> {
    await this.set(id, { attempts, failedAt: at, lastError: error });
  }

  private async set(id: string, values: Partial<typeof events.$inferInsert>): Promise<void> {
    await this.database.current().update(events).set(values).where(eq(events.id, id));
  }
}
