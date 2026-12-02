import type { CaregiverFacts, CaregiverLookup } from '../../../shared/application/ports.js';
import { authorize, type Kind, type Records } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import type { Finding } from '../../../shared/eligibility/policy.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { Notifier, StaffDirectory } from '../../../shared/notifications/ports.js';
import type { Outbox } from '../../../shared/outbox/outbox.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import { timeText } from '../../../shared/time/zoned.js';
import { engagementOn, type Problem } from '../../scheduling/application/board.js';
import type { VisitChange } from '../../scheduling/application/ports.js';
import type {
  SchedulingService,
  VisitView,
} from '../../scheduling/application/scheduling-service.js';
import { termsChanged, type Visit } from '../../scheduling/domain/visit.js';
import { effectiveStatus, isLive, type CallOff, type Offer } from '../domain/coverage.js';

export const OFFER_DEADLINE = 'coverage.offer.deadlineReached';

export type QueueStatus = 'uncovered' | 'offered' | 'accepted' | 'escalated' | 'problem';

export type QueueItem = {
  visit: VisitView;
  reason: string;
  status: QueueStatus;
  pendingOffers: number;
  acceptedOffers: number;
};

export type Suggestion = {
  caregiverId: string;
  name: string;
  phone: string | null;
  engagement: 'employee' | 'contractor' | null;
  outcome: 'eligible' | 'warning' | 'blocked';
  reasons: string[];
  concerns: Array<{ severity: Finding['severity']; code: string; message: string }>;
  knownToClient: boolean;
  weeklyMinutesBefore: number;
  weeklyMinutesAfter: number;
  preferredWeeklyMinutes: number | null;
  /** Their other visits that day, so the knock-on effect is visible. */
  sameDay: Array<{ startMinute: number; endMinute: number }>;
  canSignIn: boolean;
};

export type OfferView = Offer & { caregiverName: string; deadlineText: string };

export type OwnOffer = {
  id: string;
  status: Offer['status'];
  date: string;
  startMinute: number;
  endMinute: number;
  service: string | null;
  city: string;
  message: string | null;
  deadlineText: string;
};

export class CoverageService {
  constructor(
    private readonly callOffs: Kind<CallOff>,
    private readonly offers: Kind<Offer>,
    private readonly scheduling: SchedulingService,
    private readonly caregivers: CaregiverLookup,
    private readonly cities: (
      tenantId: string,
      locationIds: string[],
    ) => Promise<Map<string, string>>,
    private readonly records: Records,
    private readonly clock: AgencyClock,
    private readonly notifier: Notifier,
    private readonly staff: () => StaffDirectory,
    private readonly outbox: Outbox,
    private readonly defaultDeadline: (tenantId: string) => Promise<number | null>,
  ) {}

  async queue(actor: ActorContext): Promise<QueueItem[]> {
    authorize(actor, P.coverage.callOffs.read);
    const now = this.records.now();
    const visits = await this.scheduling.needingCover(actor.tenantId);
    const where = { visitId: visits.map((visit) => visit.id) };
    const offers = await this.offers.store.list(actor.tenantId, { where });
    const callOffs = await this.callOffs.store.list(actor.tenantId, { where });
    return visits.map((visit) => {
      const live = offers.filter((offer) => offer.visitId === visit.id && isLive(offer, now));
      const accepted = live.filter((offer) => offer.status === 'accepted').length;
      const callOff = callOffs.filter((item) => item.visitId === visit.id).at(-1);
      const status: QueueStatus = visit.caregiverId
        ? 'problem'
        : accepted
          ? 'accepted'
          : visit.escalatedAt
            ? 'escalated'
            : live.length
              ? 'offered'
              : 'uncovered';
      const problems = visit.problems.map((problem: Problem) => problem.message).join('. ');
      return {
        visit,
        status,
        reason:
          [callOff && !visit.caregiverId ? `Call-off: ${callOff.reason}` : '', problems]
            .filter(Boolean)
            .join('. ') || 'Unassigned',
        pendingOffers: live.length - accepted,
        acceptedOffers: accepted,
      };
    });
  }

  /** The caregiver cannot come. The visit becomes open; nobody else is moved. */
  callOff(
    actor: ActorContext,
    visitId: string,
    input: { reason: string; version: number },
  ): Promise<CallOff> {
    authorize(actor, P.coverage.callOffs.create);
    return this.records.run(async () => {
      const visit = await this.scheduling.lockVisit(actor.tenantId, visitId);
      if (visit.version !== input.version) {
        throw new ConflictError('CONFLICT', 'The visit was changed by someone else. Reload it.');
      }
      if (!visit.caregiverId) {
        throw new ValidationError('Nobody is assigned to this visit');
      }
      const callOff = await this.records.create(this.callOffs, actor, {
        visitId,
        caregiverId: visit.caregiverId,
        reason: input.reason.trim(),
      });
      await this.scheduling.release(actor, visitId);
      await this.tellOffice(
        actor.tenantId,
        'Call-off recorded',
        `${this.when(visit)} now needs cover.`,
        visitId,
        actor.actorId,
      );
      return callOff;
    });
  }

  async suggestions(
    actor: ActorContext,
    visitId: string,
  ): Promise<{
    visit: VisitView;
    suggestions: Suggestion[];
    defaultDeadlineMinutes: number | null;
  }> {
    authorize(actor, P.coverage.suggestions.read);
    const visit = await this.scheduling.find(actor.tenantId, visitId);
    if (!visit) {
      throw new NotFoundError('Visit', visitId);
    }
    const board = await this.scheduling.boardFor([visit]);
    const known = await this.scheduling.knownClients(actor.tenantId, visit.clientId);
    const called = new Set(
      (await this.callOffs.store.list(actor.tenantId, { where: { visitId } })).map(
        (item) => item.caregiverId,
      ),
    );
    const suggestions = [...board.caregivers.values()]
      .filter((person) => person.active && person.id !== visit.caregiverId)
      .map((person): Suggestion => {
        const { findings, outcome } = board.check(visit, person.id);
        const before = board.weeklyMinutes(person.id, visit.date, visit.id);
        const blocked = new Set(findings.map((finding) => finding.code));
        const reasons = [
          blocked.has('credentialMissing') || blocked.has('credentialExpired') ? '' : 'Qualified',
          ['unavailable', 'availabilityUnknown', 'timeOff', 'doubleBooked'].some((code) =>
            blocked.has(code as Finding['code']),
          )
            ? ''
            : 'Available',
          known.has(person.id) ? 'Known to client' : '',
        ].filter(Boolean);
        const concerns: Suggestion['concerns'] = [...findings];
        if (called.has(person.id)) {
          concerns.push({
            severity: 'warning',
            code: 'calledOff',
            message: 'Called off this visit',
          });
        }
        return {
          caregiverId: person.id,
          name: person.name,
          phone: person.phone,
          engagement: engagementOn(person, visit.date),
          outcome: outcome === 'eligible' && called.has(person.id) ? 'warning' : outcome,
          reasons,
          concerns,
          knownToClient: known.has(person.id),
          weeklyMinutesBefore: before,
          weeklyMinutesAfter: before + visit.endMinute - visit.startMinute,
          preferredWeeklyMinutes: person.preferredWeeklyMinutes,
          sameDay: board
            .othersOf(person.id, visit.id)
            .filter((other) => other.date === visit.date)
            .map(({ startMinute, endMinute }) => ({ startMinute, endMinute })),
          canSignIn: person.userId !== null,
        };
      });
    const rank = { eligible: 0, warning: 1, blocked: 2 };
    suggestions.sort(
      (a, b) =>
        rank[a.outcome] - rank[b.outcome] ||
        // Whoever just called off goes after everyone else as suitable.
        Number(called.has(a.caregiverId)) - Number(called.has(b.caregiverId)) ||
        Number(b.knownToClient) - Number(a.knownToClient) ||
        a.name.localeCompare(b.name),
    );
    const [view] = await this.scheduling.views(actor.tenantId, [visit], board);
    return {
      visit: view as VisitView,
      suggestions,
      defaultDeadlineMinutes: await this.defaultDeadline(actor.tenantId),
    };
  }

  /** Puts an employee on an open visit. */
  assign(
    actor: ActorContext,
    visitId: string,
    input: { caregiverId: string; overrideReason: string | null },
  ): Promise<Visit> {
    authorize(actor, P.scheduling.assignments.assign);
    return this.scheduling.commitAssignment(
      actor,
      visitId,
      input.caregiverId,
      'assign',
      input.overrideReason,
    );
  }

  async offersFor(actor: ActorContext, visitId: string): Promise<OfferView[]> {
    authorize(actor, P.coverage.offers.read);
    const offers = await this.offers.store.list(actor.tenantId, {
      where: { visitId },
      direction: 'desc',
    });
    const people = await this.caregivers.facts(
      actor.tenantId,
      offers.map((offer) => offer.caregiverId),
    );
    return Promise.all(
      offers.map(async (offer) => ({
        ...offer,
        status: effectiveStatus(offer, this.records.now()),
        caregiverName: people.find((person) => person.id === offer.caregiverId)?.name ?? '',
        deadlineText: await this.clock.text(actor.tenantId, offer.deadlineAt),
      })),
    );
  }

  sendOffer(
    actor: ActorContext,
    visitId: string,
    input: { caregiverId: string; deadlineMinutes: number; message: string | null },
  ): Promise<Offer> {
    authorize(actor, P.coverage.offers.create);
    return this.records.run(async () => {
      const visit = await this.scheduling.lockVisit(actor.tenantId, visitId);
      const now = this.records.now();
      await this.assertOpen(visit, now);
      const board = await this.scheduling.boardFor([visit]);
      const person = board.caregivers.get(input.caregiverId);
      if (!person) {
        throw new ValidationError('Unknown caregiver');
      }
      if (engagementOn(person, visit.date) !== 'contractor') {
        throw new ValidationError('Offers are for contractors. Employees are assigned directly.');
      }
      if (!person.userId) {
        throw new ValidationError(`${person.name} has no sign-in account to receive an offer`);
      }
      if (!board.client(visit.clientId)?.active) {
        throw new ValidationError('The client is not active');
      }
      this.assertEligible(board.check(visit, person.id).findings);
      const start = await this.startOf(visit);
      const deadlineAt = new Date(now.getTime() + input.deadlineMinutes * 60_000);
      if (deadlineAt > start) {
        throw new ValidationError('The deadline must be before the visit starts');
      }
      const existing = await this.offers.store.list(actor.tenantId, {
        where: { visitId, caregiverId: person.id, status: ['pending', 'accepted'] },
      });
      for (const offer of existing) {
        if (isLive(offer, now)) {
          throw new ConflictError('OFFER_EXISTS', `${person.name} already has an offer`);
        }
        await this.close(actor, offer, 'expired', 'No response by the deadline');
      }
      const offer = await this.records.create(this.offers, actor, {
        visitId,
        caregiverId: person.id,
        message: input.message,
        deadlineAt,
        status: 'pending',
        respondedAt: null,
        closedReason: null,
      });
      // A new offer gives the search another chance before it is escalated again.
      await this.scheduling.clearEscalation(actor, visitId);
      await this.outbox.publish({
        tenantId: actor.tenantId,
        type: OFFER_DEADLINE,
        payload: { offerId: offer.id },
        occurredAt: deadlineAt,
      });
      await this.tellCaregiver(
        person,
        actor.tenantId,
        'Can you cover a visit?',
        `${this.when(visit)}. Please answer by ${await this.clock.text(actor.tenantId, deadlineAt)}.`,
      );
      return offer;
    });
  }

  withdraw(actor: ActorContext, offerId: string): Promise<void> {
    authorize(actor, P.coverage.offers.create);
    return this.records.run(async () => {
      const { offer, visit } = await this.lockOffer(actor.tenantId, offerId);
      if (!isLive(offer, this.records.now())) {
        throw new ValidationError('This offer is already closed');
      }
      await this.close(actor, offer, 'withdrawn', 'Withdrawn by the office');
      await this.tellWithdrawn(visit, offer.caregiverId);
    });
  }

  /** Gives the visit to whoever accepted, after checking again that they still can. */
  confirm(actor: ActorContext, offerId: string): Promise<void> {
    authorize(actor, P.coverage.offers.confirm);
    return this.records.run(async () => {
      const { offer, visit } = await this.lockOffer(actor.tenantId, offerId);
      if (offer.status !== 'accepted') {
        throw new ValidationError('Only an accepted offer can be confirmed');
      }
      await this.assertOpen(visit, this.records.now());
      // Closed first, so assigning does not withdraw the offer being confirmed.
      await this.close(actor, offer, 'confirmed', null);
      await this.scheduling.commitAssignment(actor, visit.id, offer.caregiverId, 'offer');
    });
  }

  // --- the caregiver's side ----------------------------------------------------------------

  async ownOffers(actor: ActorContext, caregiverId: string): Promise<OwnOffer[]> {
    authorize(actor, P.selfService.offers.respond);
    const offers = await this.offers.store.list(actor.tenantId, {
      where: { caregiverId },
      direction: 'desc',
    });
    const { date: today } = await this.clock.now(actor.tenantId);
    const found: Array<{ offer: Offer; visit: Visit }> = [];
    for (const offer of offers.slice(0, 100)) {
      const visit = await this.scheduling.find(actor.tenantId, offer.visitId);
      if (visit && visit.date >= today) {
        found.push({ offer, visit });
      }
    }
    const cities = await this.cities(
      actor.tenantId,
      found.map(({ visit }) => visit.locationId),
    );
    return Promise.all(
      found.map(async ({ offer, visit }) => ({
        id: offer.id,
        status: effectiveStatus(offer, this.records.now()),
        date: visit.date,
        startMinute: visit.startMinute,
        endMinute: visit.endMinute,
        service: visit.service,
        // Who and where exactly stays private until the visit is theirs.
        city: cities.get(visit.locationId) ?? '',
        message: offer.message,
        deadlineText: await this.clock.text(actor.tenantId, offer.deadlineAt),
      })),
    );
  }

  respond(
    actor: ActorContext,
    caregiverId: string,
    offerId: string,
    answer: 'accepted' | 'declined',
  ): Promise<Offer['status']> {
    authorize(actor, P.selfService.offers.respond);
    return this.records.run(async () => {
      const { offer, visit } = await this.lockOffer(actor.tenantId, offerId);
      if (offer.caregiverId !== caregiverId) {
        throw new NotFoundError('Offer', offerId);
      }
      // Pressing the button twice is not an error.
      if (offer.status === answer) {
        return answer;
      }
      const now = this.records.now();
      const status = effectiveStatus(offer, now);
      if (status === 'expired') {
        throw new ConflictError('OFFER_EXPIRED', 'The deadline for this offer has passed');
      }
      if (status !== 'pending') {
        throw new ConflictError('OFFER_CLOSED', `This offer is ${status}`);
      }
      await this.records.change(
        this.offers,
        actor,
        offer.id,
        offer.version,
        { status: answer, respondedAt: now },
        answer,
      );
      const [person] = await this.caregivers.facts(actor.tenantId, [caregiverId]);
      const name = person?.name ?? 'A caregiver';
      await this.tellOffice(
        actor.tenantId,
        answer === 'accepted' ? 'Offer accepted' : 'Offer declined',
        answer === 'accepted'
          ? `${name} accepted ${this.when(visit)}. Confirm it to finish.`
          : `${name} declined ${this.when(visit)}.`,
        visit.id,
      );
      if (answer === 'declined') {
        await this.escalateIfDry(actor, visit);
      }
      return answer;
    });
  }

  // --- events ------------------------------------------------------------------------------

  /** The deadline came. Silence never means yes. */
  async deadlineReached(tenantId: string, offerId: string): Promise<void> {
    const found = await this.offers.store.find(tenantId, offerId);
    if (found?.status !== 'pending') {
      return;
    }
    const { offer, visit } = await this.lockOffer(tenantId, offerId);
    if (offer.status !== 'pending') {
      return;
    }
    const actor = this.system(tenantId, offer.createdBy);
    await this.close(actor, offer, 'expired', 'No response by the deadline');
    await this.escalateIfDry(actor, visit);
  }

  /** A visit changed: offers made for its old details no longer stand. */
  async visitChanged(actor: ActorContext, { before, after }: VisitChange): Promise<void> {
    const over =
      after.status !== 'scheduled' || after.caregiverId !== null || termsChanged(before, after);
    if (!over) {
      return;
    }
    const offers = await this.offers.store.list(actor.tenantId, {
      where: { visitId: after.id, status: ['pending', 'accepted'] },
    });
    for (const offer of offers) {
      await this.close(
        actor,
        offer,
        'withdrawn',
        after.status === 'cancelled'
          ? 'The visit was cancelled'
          : after.caregiverId
            ? 'The visit was filled'
            : 'The visit changed',
      );
      await this.tellWithdrawn(before, offer.caregiverId);
    }
  }

  // --- internals ---------------------------------------------------------------------------

  /** The visit first, then the offer: the order every change here uses. */
  private async lockOffer(
    tenantId: string,
    offerId: string,
  ): Promise<{ offer: Offer; visit: Visit }> {
    const found = await this.records.require(this.offers, tenantId, offerId);
    const visit = await this.scheduling.lockVisit(tenantId, found.visitId);
    const offer = await this.offers.store.lock(tenantId, offerId);
    if (!offer) {
      throw new NotFoundError('Offer', offerId);
    }
    return { offer, visit };
  }

  private close(
    actor: ActorContext,
    offer: Offer,
    status: 'expired' | 'withdrawn' | 'confirmed',
    reason: string | null,
  ): Promise<Offer> {
    return this.records.change(
      this.offers,
      actor,
      offer.id,
      offer.version,
      { status, closedReason: reason },
      status,
    );
  }

  private async escalateIfDry(actor: ActorContext, visit: Visit): Promise<void> {
    const now = this.records.now();
    const offers = await this.offers.store.list(actor.tenantId, { where: { visitId: visit.id } });
    if (visit.status !== 'scheduled' || visit.caregiverId || offers.some((o) => isLive(o, now))) {
      return;
    }
    await this.scheduling.escalate(actor, visit.id);
    await this.tellOffice(
      actor.tenantId,
      'Visit still uncovered',
      `${this.when(visit)} has no one, and no offers are waiting. It needs a call.`,
      visit.id,
    );
  }

  private assertEligible(findings: readonly Finding[]): void {
    const blocks = findings.filter((finding) => finding.severity === 'block');
    if (blocks.length > 0) {
      throw new ValidationError(blocks.map((finding) => finding.message).join('. '));
    }
  }

  private async assertOpen(visit: Visit, now: Date): Promise<void> {
    if (visit.status !== 'scheduled') {
      throw new ValidationError(`This visit is ${visit.status.replace('_', ' ')}`);
    }
    if (visit.caregiverId) {
      throw new ConflictError('ALREADY_COVERED', 'Someone is already assigned to this visit');
    }
    if ((await this.startOf(visit)) <= now) {
      throw new ValidationError('This visit has already started');
    }
  }

  private startOf(visit: Visit): Promise<Date> {
    return this.clock.toInstant(visit.tenantId, { date: visit.date, minute: visit.startMinute });
  }

  private when(visit: Visit): string {
    return `${visit.date}, ${timeText(visit.startMinute)}–${timeText(visit.endMinute)}`;
  }

  private system(tenantId: string, actorId: string): ActorContext {
    return { tenantId, actorId, roles: [], permissions: [], requestId: 'offer-deadline' };
  }

  private async tellOffice(
    tenantId: string,
    title: string,
    body: string,
    visitId: string,
    except?: string,
  ): Promise<void> {
    const holders = await this.staff().holders(tenantId, P.coverage.callOffs.read);
    await this.notifier.notify({
      tenantId,
      userIds: holders.filter((id) => id !== except),
      category: 'coverage',
      title,
      body,
      link: `/coverage/${visitId}`,
      email: true,
    });
  }

  private async tellCaregiver(
    person: Pick<CaregiverFacts, 'userId'>,
    tenantId: string,
    title: string,
    body: string,
  ): Promise<void> {
    if (person.userId) {
      await this.notifier.notify({
        tenantId,
        userIds: [person.userId],
        category: 'coverage',
        title,
        body,
        link: '/my/offers',
        email: true,
      });
    }
  }

  private async tellWithdrawn(visit: Visit, caregiverId: string): Promise<void> {
    const [person] = await this.caregivers.facts(visit.tenantId, [caregiverId]);
    if (person) {
      await this.tellCaregiver(
        person,
        visit.tenantId,
        'An offer was withdrawn',
        `${this.when(visit)} no longer needs your cover.`,
      );
    }
  }
}
