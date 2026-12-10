import type { AuditLog } from '../../../shared/audit/audit-log.js';
import { authorizePlatform } from '../../../shared/application/platform-authorization.js';
import { PlatformPermission } from '../../../shared/auth/permissions.js';
import type { Clock } from '../../../shared/clock/clock.js';
import {
  ConcurrentModificationError,
  NotFoundError,
} from '../../../shared/errors/domain-error.js';
import type { OperatorPrincipal } from '../../../shared/http/actor.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import type {
  AgencyLifecycleRepository,
  AgencyLifecycleState,
  AgencyLifecycleStatus,
  AgencyLifecycleView,
} from '../domain/agency-lifecycle.js';

export class PlatformAgencyLifecycleService {
  constructor(
    private readonly agencies: AgencyLifecycleRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLog,
    private readonly clock: Clock,
  ) {}

  suspend(
    operator: OperatorPrincipal,
    requestId: string,
    agencyId: string,
    expectedVersion: number,
  ): Promise<AgencyLifecycleView> {
    authorizePlatform(operator, PlatformPermission.agencies.suspend);
    return this.transition(
      operator,
      requestId,
      agencyId,
      expectedVersion,
      'suspended',
      'platform.agency.suspended',
    );
  }

  activate(
    operator: OperatorPrincipal,
    requestId: string,
    agencyId: string,
    expectedVersion: number,
  ): Promise<AgencyLifecycleView> {
    authorizePlatform(operator, PlatformPermission.agencies.activate);
    return this.transition(
      operator,
      requestId,
      agencyId,
      expectedVersion,
      'active',
      'platform.agency.activated',
    );
  }

  private transition(
    operator: OperatorPrincipal,
    requestId: string,
    agencyId: string,
    expectedVersion: number,
    status: AgencyLifecycleStatus,
    action: string,
  ): Promise<AgencyLifecycleView> {
    return this.unitOfWork.run(async () => {
      const current = await this.agencies.findForUpdate(agencyId);
      if (!current) {
        throw new NotFoundError('Agency', agencyId);
      }
      if (current.version !== expectedVersion) {
        throw new ConcurrentModificationError('Agency', agencyId);
      }
      if (current.status === status) {
        return this.toView(current);
      }

      const now = this.clock.now();
      const updated = await this.agencies.updateStatus({
        id: agencyId,
        expectedVersion,
        status,
        updatedBy: operator.operatorId,
        updatedAt: now,
      });
      if (!updated) {
        throw new ConcurrentModificationError('Agency', agencyId);
      }
      await this.audit.record({
        tenantId: agencyId,
        actorId: operator.operatorId,
        action,
        entityType: 'agency',
        entityId: agencyId,
        requestId,
        occurredAt: now,
      });
      return updated;
    });
  }

  private toView(state: AgencyLifecycleState): AgencyLifecycleView {
    return { ...state, updatedAt: state.updatedAt.toISOString() };
  }
}
