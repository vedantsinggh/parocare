import type { AuditLog } from '../../../shared/audit/audit-log.js';
import { hasPermission, Permission } from '../../../shared/auth/permissions.js';
import type { Clock } from '../../../shared/clock/clock.js';
import {
  AuthorizationError,
  ConcurrentModificationError,
  NotFoundError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import {
  validateSettings,
  type Settings,
  type SettingsRepository,
  type SettingsValues,
} from '../domain/settings.js';

export class SettingsService {
  constructor(
    private readonly settings: SettingsRepository,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLog,
  ) {}

  async get(actor: ActorContext): Promise<Settings> {
    this.authorize(actor, Permission.agency.settings.read);
    return this.require(actor.tenantId);
  }

  async update(
    actor: ActorContext,
    input: SettingsValues & { version: number },
  ): Promise<Settings> {
    this.authorize(actor, Permission.agency.settings.update);
    const { version, ...values } = input;
    const next = validateSettings(values);
    return this.unitOfWork.run(async () => {
      const current = await this.require(actor.tenantId);
      const now = this.clock.now();
      if (!(await this.settings.update(actor.tenantId, next, version, actor.actorId, now))) {
        throw new ConcurrentModificationError('Agency settings', actor.tenantId);
      }
      const changed = (Object.keys(next) as Array<keyof SettingsValues>).filter(
        (key) => current[key] !== next[key],
      );
      await this.audit.record({
        tenantId: actor.tenantId,
        actorId: actor.actorId,
        action: 'agency.settings.updated',
        entityType: 'agency',
        entityId: actor.tenantId,
        requestId: actor.requestId,
        occurredAt: now,
        details: { changed },
      });
      return this.require(actor.tenantId);
    });
  }

  private authorize(actor: ActorContext, permission: string): void {
    if (!hasPermission(actor.permissions, permission)) {
      throw new AuthorizationError(permission);
    }
  }

  private async require(tenantId: string): Promise<Settings> {
    const settings = await this.settings.find(tenantId);
    if (!settings) {
      throw new NotFoundError('Agency', tenantId);
    }
    return settings;
  }
}
