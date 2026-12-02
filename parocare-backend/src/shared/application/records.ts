import type { AuditLog } from '../audit/audit-log.js';
import { hasPermission } from '../auth/permissions.js';
import type { Clock } from '../clock/clock.js';
import {
  AuthorizationError,
  ConcurrentModificationError,
  NotFoundError,
} from '../errors/domain-error.js';
import type { ActorContext } from '../http/actor.js';
import type { IdGenerator } from '../ids/id-generator.js';
import type { RecordMeta, RecordStore } from '../persistence/record-store.js';
import type { UnitOfWork } from '../persistence/unit-of-work.js';

export type NewRecord<T extends RecordMeta> = Omit<T, keyof RecordMeta>;

export type Kind<T extends RecordMeta> = {
  store: RecordStore<T>;
  /** Used in errors, for example Client. */
  label: string;
  /** Used in audit actions, for example clients.contact. */
  audit: string;
};

export function authorize(actor: ActorContext, permission: string): void {
  if (!hasPermission(actor.permissions, permission)) {
    throw new AuthorizationError(permission);
  }
}

/**
 * The steps every change to a tenant record shares: stamping, version checks, and an audit
 * entry naming the changed fields but never their values.
 */
export class Records {
  constructor(
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly auditLog: AuditLog,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  now(): Date {
    return this.clock.now();
  }

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.unitOfWork.run(work);
  }

  async require<T extends RecordMeta>(kind: Kind<T>, tenantId: string, id: string): Promise<T> {
    const record = await kind.store.find(tenantId, id);
    if (!record) {
      throw new NotFoundError(kind.label, id);
    }
    return record;
  }

  /** A stamped record, not yet stored. */
  build<T extends RecordMeta>(actor: ActorContext, data: NewRecord<T>): T {
    const now = this.clock.now();
    return {
      ...data,
      id: this.ids.uuid(),
      tenantId: actor.tenantId,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.actorId,
      updatedBy: actor.actorId,
      deletedAt: null,
      deletedBy: null,
      version: 1,
    } as unknown as T;
  }

  create<T extends RecordMeta>(kind: Kind<T>, actor: ActorContext, data: NewRecord<T>): Promise<T> {
    const record = this.build<T>(actor, data);
    return this.run(async () => {
      await kind.store.insert(record);
      await this.note(actor, `${kind.audit}.created`, kind.label, record.id);
      return record;
    });
  }

  /** Applies a change if nobody else changed the record since `version` was read. */
  change<T extends RecordMeta>(
    kind: Kind<T>,
    actor: ActorContext,
    id: string,
    version: number,
    patch: Partial<NewRecord<T>>,
    action = 'updated',
  ): Promise<T> {
    return this.run(async () => {
      const current = await this.require(kind, actor.tenantId, id);
      const next = {
        ...current,
        ...patch,
        updatedAt: this.clock.now(),
        updatedBy: actor.actorId,
        version: current.version + 1,
      };
      if (current.version !== version || !(await kind.store.update(next, version))) {
        throw new ConcurrentModificationError(kind.label, id);
      }
      await this.note(actor, `${kind.audit}.${action}`, kind.label, id, Object.keys(patch));
      return next;
    });
  }

  /** Soft delete: the row stays for history. */
  remove<T extends RecordMeta>(kind: Kind<T>, actor: ActorContext, id: string): Promise<void> {
    return this.run(async () => {
      const current = await this.require(kind, actor.tenantId, id);
      const now = this.clock.now();
      const next = {
        ...current,
        deletedAt: now,
        deletedBy: actor.actorId,
        updatedAt: now,
        updatedBy: actor.actorId,
        version: current.version + 1,
      };
      if (!(await kind.store.update(next, current.version))) {
        throw new ConcurrentModificationError(kind.label, id);
      }
      await this.note(actor, `${kind.audit}.deleted`, kind.label, id);
    });
  }

  note(
    actor: ActorContext,
    action: string,
    entityType: string,
    entityId: string,
    changed?: string[],
  ): Promise<void> {
    return this.auditLog.record({
      tenantId: actor.tenantId,
      actorId: actor.actorId,
      action,
      entityType,
      entityId,
      requestId: actor.requestId,
      occurredAt: this.clock.now(),
      ...(changed ? { details: { changed } } : {}),
    });
  }
}
