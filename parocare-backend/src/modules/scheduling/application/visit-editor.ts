import type { CaregiverLookup, ClientLookup } from '../../../shared/application/ports.js';
import type { Kind, Records } from '../../../shared/application/records.js';
import { hasPermission, Permission as P } from '../../../shared/auth/permissions.js';
import type { Finding, FindingCode } from '../../../shared/eligibility/policy.js';
import {
  AuthorizationError,
  ConflictError,
  DomainError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import { OVERRIDABLE, termsChanged, type Visit } from '../domain/visit.js';
import { Board, engagementOn } from './board.js';
import type { VisitChange, VisitListener } from './ports.js';
import type { VisitNotices } from './visit-notices.js';

export type Assignment = Pick<
  Visit,
  'caregiverId' | 'assignedAs' | 'overrideCodes' | 'overrideReason' | 'overrideBy'
>;

export const OPEN: Assignment = {
  caregiverId: null,
  assignedAs: null,
  overrideCodes: [],
  overrideReason: null,
  overrideBy: null,
};

/** How an assignment came about. Only an accepted offer may assign a contractor. */
export type Via = 'assign' | 'offer';

export class AssignmentBlockedError extends DomainError {
  constructor(readonly findings: readonly Finding[]) {
    super('ASSIGNMENT_BLOCKED', 422, findings.map((item) => item.message).join('. '));
  }
}

/** The one place a visit is written, so every rule and notice applies however it changes. */
export class VisitEditor {
  constructor(
    readonly kind: Kind<Visit>,
    private readonly records: Records,
    private readonly clients: ClientLookup,
    private readonly caregivers: CaregiverLookup,
    private readonly notices: VisitNotices,
    private readonly listener: () => VisitListener,
  ) {}

  board(tenantId: string, range: { from: string; to: string; clientIds?: readonly string[] }) {
    return Board.load(
      { visits: this.kind.store, clients: this.clients, caregivers: this.caregivers },
      tenantId,
      range,
    );
  }

  async lock(tenantId: string, id: string): Promise<Visit> {
    const visit = await this.kind.store.lock(tenantId, id);
    if (!visit) {
      throw new NotFoundError('Visit', id);
    }
    return visit;
  }

  /** Work that has begun, and days gone by, stay as they were. */
  assertEditable(visit: Visit, today: string): void {
    if (visit.status !== 'scheduled') {
      throw new ValidationError(`This visit is ${visit.status.replace('_', ' ')}`);
    }
    if (visit.date < today) {
      throw new ValidationError('Past visits cannot be changed');
    }
  }

  async assertLocation(tenantId: string, clientId: string, locationId: string): Promise<void> {
    const [place] = await this.clients.locations(tenantId, [locationId]);
    if (place?.clientId !== clientId) {
      throw new ValidationError('Choose one of the client’s locations');
    }
  }

  /** Decides an assignment, or refuses it with the reasons. Hold the caregiver's lock. */
  decide(
    actor: ActorContext,
    board: Board,
    visit: Visit,
    caregiverId: string,
    via: Via,
    overrideReason: string | null,
  ): Assignment {
    const caregiver = board.caregivers.get(caregiverId);
    const type = caregiver ? engagementOn(caregiver, visit.date) : null;
    if (type === 'contractor' && via !== 'offer') {
      throw new ConflictError(
        'OFFER_REQUIRED',
        'Contractors must accept an offer before they are assigned',
      );
    }
    const blocks = board
      .check(visit, caregiverId)
      .findings.filter((finding) => finding.severity === 'block');
    if (blocks.length === 0) {
      return { ...OPEN, caregiverId, assignedAs: type };
    }
    const overridable = blocks.every((finding) => OVERRIDABLE.includes(finding.code));
    if (!overridable || !overrideReason?.trim()) {
      throw new AssignmentBlockedError(blocks);
    }
    if (!hasPermission(actor.permissions, P.scheduling.assignments.override)) {
      throw new AuthorizationError(P.scheduling.assignments.override);
    }
    return {
      caregiverId,
      assignedAs: type,
      overrideCodes: blocks.map((finding) => finding.code as FindingCode),
      overrideReason: overrideReason.trim(),
      overrideBy: actor.actorId,
    };
  }

  async lockCaregiver(tenantId: string, id: string): Promise<void> {
    if (!(await this.caregivers.lock(tenantId, id))) {
      throw new ValidationError('Unknown caregiver');
    }
  }

  /** Stores a change to a locked visit and tells everyone concerned. */
  async save(
    actor: ActorContext,
    before: Visit,
    patch: Partial<Visit>,
    action = 'updated',
    /** Collects the change instead of announcing it, for a batch. */
    batch?: VisitChange[],
  ): Promise<Visit> {
    const changes = { ...patch };
    const next = { ...before, ...patch };
    // Whoever is found, or a new set of terms, ends an escalation.
    if (before.escalatedAt && (next.caregiverId || termsChanged(before, next))) {
      changes.escalatedAt = null;
    }
    const after = await this.records.change(
      this.kind,
      actor,
      before.id,
      before.version,
      changes,
      action,
    );
    if (patch.overrideReason) {
      await this.records.note(actor, 'scheduling.assignment.overridden', 'Visit', before.id, [
        ...after.overrideCodes,
      ]);
    }
    if (batch) {
      batch.push({ before, after });
    } else {
      await this.notices.changed({ before, after });
    }
    await this.listener()(actor, { before, after });
    return after;
  }
}
