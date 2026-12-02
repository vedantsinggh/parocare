/** Columns every tenant record carries. */
export type RecordMeta = {
  id: string;
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
  deletedAt: Date | null;
  deletedBy: string | null;
  version: number;
};

/** Equality, or membership when given a list. */
export type Filter<T> = { [K in keyof T]?: T[K] | ReadonlyArray<T[K]> };

export type ListOptions<T> = {
  where?: Filter<T>;
  orderBy?: keyof T & string;
  direction?: 'asc' | 'desc';
  /** Inclusive at both ends. */
  between?: { field: keyof T & string; from?: string; to?: string };
};

export type PageOptions<T> = ListOptions<T> & {
  page: number;
  pageSize: number;
  search?: { text: string; fields: ReadonlyArray<keyof T & string> };
};

/** Storage for one kind of tenant record. Soft-deleted records are invisible. */
export interface RecordStore<T extends RecordMeta> {
  list(tenantId: string, options?: ListOptions<T>): Promise<T[]>;
  page(tenantId: string, options: PageOptions<T>): Promise<{ items: T[]; totalItems: number }>;
  find(tenantId: string, id: string): Promise<T | null>;
  /** Locks the record until the unit of work ends, to serialize changes beneath it. */
  lock(tenantId: string, id: string): Promise<T | null>;
  insert(record: T): Promise<void>;
  /** False when the stored version is not `expectedVersion`. */
  update(record: T, expectedVersion: number): Promise<boolean>;
}
