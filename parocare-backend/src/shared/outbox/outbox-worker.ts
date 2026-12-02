import type { Clock } from '../clock/clock.js';
import type { Logger } from '../logging/logger.js';
import type { UnitOfWork } from '../persistence/unit-of-work.js';
import type { OutboxEvent, OutboxQueue } from './outbox.js';

/** Delivery is at least once, so handlers must be safe to repeat. */
export type OutboxHandler = (event: OutboxEvent) => Promise<void>;

export type OutboxHandlers = ReadonlyMap<string, readonly OutboxHandler[]>;

export type OutboxWorkerOptions = {
  maxAttempts: number;
  baseDelayMs: number;
  batchSize: number;
};

export const DEFAULT_OUTBOX_OPTIONS: OutboxWorkerOptions = {
  maxAttempts: 8,
  baseDelayMs: 5_000,
  batchSize: 50,
};

const MAX_ERROR_LENGTH = 500;

function describeError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, MAX_ERROR_LENGTH);
}

export class OutboxWorker {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;

  constructor(
    private readonly queue: OutboxQueue,
    private readonly handlers: OutboxHandlers,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly logger: Logger,
    private readonly options: OutboxWorkerOptions = DEFAULT_OUTBOX_OPTIONS,
  ) {}

  /** Handles one due event. Returns false when nothing is due. */
  processNext(): Promise<boolean> {
    return this.unitOfWork.run(async () => {
      const event = await this.queue.claimNext(this.clock.now());
      if (!event) {
        return false;
      }
      try {
        // Nested unit of work: a failing handler undoes its own writes only.
        await this.unitOfWork.run(async () => {
          for (const handler of this.handlers.get(event.type) ?? []) {
            await handler(event);
          }
        });
        await this.queue.markProcessed(event.id, this.clock.now());
      } catch (error) {
        await this.recordFailure(event, error);
      }
      return true;
    });
  }

  async drain(): Promise<number> {
    let handled = 0;
    while (handled < this.options.batchSize && (await this.processNext())) {
      handled += 1;
    }
    return handled;
  }

  start(intervalMs: number): void {
    if (this.timer) {
      return;
    }
    this.timer = setInterval(() => {
      if (this.running) {
        return;
      }
      this.running = this.drain()
        .catch((error: unknown) => {
          this.logger.error('outbox drain failed', { error: describeError(error) });
        })
        .finally(() => {
          this.running = null;
        });
    }, intervalMs);
  }

  /** Stops polling and waits for the batch in progress. */
  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.running;
  }

  private async recordFailure(event: OutboxEvent, error: unknown): Promise<void> {
    const attempts = event.attempts + 1;
    const message = describeError(error);
    const now = this.clock.now();
    const fields = { eventId: event.id, type: event.type, attempts, error: message };
    if (attempts >= this.options.maxAttempts) {
      await this.queue.markFailed(event.id, attempts, now, message);
      this.logger.error('outbox event failed permanently', fields);
      return;
    }
    const delay = this.options.baseDelayMs * 2 ** (attempts - 1);
    await this.queue.markRetry(event.id, attempts, new Date(now.getTime() + delay), message);
    this.logger.info('outbox event will be retried', fields);
  }
}
