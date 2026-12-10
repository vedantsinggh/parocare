import type { AuditLog } from '../../../shared/audit/audit-log.js';
import { authorizePlatform } from '../../../shared/application/platform-authorization.js';
import { PlatformPermission } from '../../../shared/auth/permissions.js';
import type { Clock } from '../../../shared/clock/clock.js';
import {
  AuthenticationError,
  ConflictError,
  ForbiddenActionError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { OperatorPrincipal } from '../../../shared/http/actor.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import type { IdGenerator } from '../../../shared/ids/id-generator.js';
import { supportSessionView, type SupportSession, type SupportSessionQuery, type SupportSessionRepository } from '../domain/support-session.js';

export class SupportSessionService {
  constructor(
    private readonly repository: SupportSessionRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditLog,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async start(operator: OperatorPrincipal, requestId: string, agencyId: string, justification: string) {
    authorizePlatform(operator, PlatformPermission.supportSessions.start);
    const reason = justification.trim();
    if (!reason || reason.length > 1000) throw new ValidationError('Justification must be 1 to 1000 characters');
    return this.uow.run(async () => {
      if (!(await this.repository.agencyExists(agencyId))) throw new NotFoundError('Agency', agencyId);
      const now = this.clock.now();
      const session: SupportSession = {
        id: this.ids.uuid(), tenantId: agencyId, operatorId: operator.operatorId,
        justification: reason, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60 * 60_000).toISOString(),
        endedAt: null, endedByOperatorId: null, startRequestId: requestId, endRequestId: null,
      };
      await this.repository.create(session);
      await this.audit.record({ tenantId: agencyId, actorId: operator.operatorId, action: 'platform.supportSession.started', entityType: 'supportSession', entityId: session.id, requestId, occurredAt: now });
      return supportSessionView(session, now);
    });
  }

  async list(operator: OperatorPrincipal, query: SupportSessionQuery) {
    authorizePlatform(operator, PlatformPermission.supportSessions.read);
    const now = this.clock.now();
    const result = await this.repository.list(query, now);
    return { ...result, items: result.items.map((session) => supportSessionView(session, now)) };
  }

  async get(operator: OperatorPrincipal, id: string) {
    authorizePlatform(operator, PlatformPermission.supportSessions.read);
    const session = await this.repository.findById(id);
    if (!session) throw new NotFoundError('Support session', id);
    return supportSessionView(session, this.clock.now());
  }

  async resolveAccess(operator: OperatorPrincipal, sessionId: string): Promise<{ tenantId: string }> {
    authorizePlatform(operator, PlatformPermission.supportSessions.start);
    const session = await this.repository.findById(sessionId);
    if (
      !session ||
      session.operatorId !== operator.operatorId ||
      supportSessionView(session, this.clock.now()).status !== 'active'
    ) {
      throw new AuthenticationError('Invalid or expired support access');
    }
    return { tenantId: session.tenantId };
  }

  async end(operator: OperatorPrincipal, requestId: string, id: string) {
    authorizePlatform(operator, PlatformPermission.supportSessions.start);
    return this.uow.run(async () => {
      const session = await this.repository.findById(id, true);
      if (!session) throw new NotFoundError('Support session', id);
      if (session.operatorId !== operator.operatorId) throw new ForbiddenActionError('SUPPORT_SESSION_OPERATOR_MISMATCH', 'Only the starting operator may end this session');
      if (session.endedAt) return supportSessionView(session, this.clock.now());
      const now = this.clock.now();
      const ended = await this.repository.end(id, operator.operatorId, now, requestId);
      if (!ended) throw new ConflictError('SUPPORT_SESSION_CONFLICT', 'Support session could not be ended');
      await this.audit.record({ tenantId: session.tenantId, actorId: operator.operatorId, action: 'platform.supportSession.ended', entityType: 'supportSession', entityId: session.id, requestId, occurredAt: now });
      return supportSessionView(ended, now);
    });
  }
}
