import { AsyncLocalStorage } from 'node:async_hooks';

import type { UnitOfWork } from '../shared/persistence/unit-of-work.js';
import type { AppDatabase } from './schema.js';

/** Hands DAOs the open transaction, if any, without passing it through use cases. */
export class DatabaseContext implements UnitOfWork {
  private readonly transaction = new AsyncLocalStorage<AppDatabase>();

  constructor(private readonly root: AppDatabase) {}

  current(): AppDatabase {
    return this.transaction.getStore() ?? this.root;
  }

  run<T>(work: () => Promise<T>): Promise<T> {
    // On a transaction, Drizzle's transaction() creates a savepoint.
    return this.current().transaction((tx) =>
      this.transaction.run(tx as unknown as AppDatabase, work),
    );
  }
}
