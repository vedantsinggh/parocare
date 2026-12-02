/**
 * Runs work atomically. Repositories, the audit log and the outbox called inside `run`
 * join the same transaction. A nested `run` rolls back on its own without aborting the outer one.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
