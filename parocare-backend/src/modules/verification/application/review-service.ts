import type { CaregiverLookup } from '../../../shared/application/ports.js';
import { authorize, type Kind, type Records } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { addDays, MINUTES_PER_DAY } from '../../../shared/eligibility/dates.js';
import { ValidationError } from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import type { WallTime } from '../../../shared/time/zoned.js';
import type {
  SchedulingService,
  VisitView,
} from '../../scheduling/application/scheduling-service.js';
import type { Visit } from '../../scheduling/domain/visit.js';
import type { ClockEvent } from '../domain/clock-event.js';
import { outcomeOf, type Outcome, type Planned, type Review } from '../domain/review.js';

/** How far back the queue looks. Older visits are still reachable one by one. */
const QUEUE_DAYS = 62;
const LONGEST_MINUTES = MINUTES_PER_DAY + 12 * 60;

export type ReviewInput =
  | { action: 'accepted' | 'notWorked'; reason: string; version: number }
  | { action: 'corrected'; reason: string; start: WallTime; end: WallTime; version: number };

export type CheckedVisit = { visit: VisitView; outcome: Outcome };

/** Actual time worked, for timesheets and billing. */
export type WorkedVisit = {
  visitId: string;
  caregiverId: string | null;
  assignedAs: Visit['assignedAs'];
  clientId: string;
  date: string;
  status: Visit['status'];
  verificationAction: Review['action'] | null;
  scheduledMinutes: number;
  actualMinutes: number | null;
  state: Outcome['state'];
};

export class ReviewService {
  constructor(
    private readonly reviews: Kind<Review>,
    private readonly clocks: Kind<ClockEvent>,
    private readonly scheduling: SchedulingService,
    private readonly caregivers: CaregiverLookup,
    private readonly records: Records,
    private readonly clock: AgencyClock,
    private readonly tolerance: (tenantId: string) => Promise<number>,
    /** Set later: whether a submitted or approved pay period covers a date. */
    private readonly settled: () => (tenantId: string, date: string) => Promise<boolean>,
  ) {}

  /** Visits that ended and need a decision, oldest first. */
  async queue(actor: ActorContext, state: 'open' | 'reviewed'): Promise<CheckedVisit[]> {
    authorize(actor, P.verification.exceptions.read);
    const { date: today } = await this.clock.now(actor.tenantId);
    const checked = await this.check(actor.tenantId, addDays(today, -QUEUE_DAYS), today);
    return checked.filter(({ outcome }) =>
      state === 'open' ? outcome.state === 'needsReview' : outcome.state === 'reviewed',
    );
  }

  async detail(actor: ActorContext, visitId: string) {
    authorize(actor, P.verification.exceptions.read);
    const visit = await this.scheduling.find(actor.tenantId, visitId);
    if (!visit) {
      throw new ValidationError('Unknown visit');
    }
    const [checked] = await this.checkVisits(actor.tenantId, [visit]);
    const history = await this.reviews.store.list(actor.tenantId, {
      where: { visitId },
      orderBy: 'seq',
    });
    const text = (instant: Date | null) =>
      instant ? this.clock.text(actor.tenantId, instant) : Promise.resolve(null);
    return {
      ...(checked as CheckedVisit),
      history: await Promise.all(
        history.map(async (item) => ({
          action: item.action,
          reason: item.reason,
          by: item.createdBy,
          at: await this.clock.text(actor.tenantId, item.createdAt),
          actualStart: await text(item.actualStart),
          actualEnd: await text(item.actualEnd),
        })),
      ),
    };
  }

  /** Records a decision. The clock evidence stays exactly as it was. */
  review(actor: ActorContext, visitId: string, input: ReviewInput) {
    authorize(actor, P.verification.exceptions.review);
    if (input.action === 'corrected') {
      authorize(actor, P.verification.clock.correct);
    }
    return this.records.run(async () => {
      const visit = await this.scheduling.lockVisit(actor.tenantId, visitId);
      if (visit.version !== input.version) {
        throw new ValidationError('The visit changed. Reload it and look again.');
      }
      const [checked] = await this.checkVisits(actor.tenantId, [visit]);
      const outcome = (checked as CheckedVisit).outcome;
      if (await this.settled()(actor.tenantId, visit.date)) {
        throw new ValidationError(
          'This visit’s pay period has been submitted, so it can’t be changed. Reopen the pay period first.',
        );
      }
      if (visit.status === 'cancelled' || outcome.state === 'pending') {
        throw new ValidationError('This visit has not finished yet');
      }
      const events = await this.events(actor.tenantId, [visitId]);
      let actualStart: Date | null = null;
      let actualEnd: Date | null = null;
      if (input.action === 'corrected') {
        const clockIn = events.find((e) => e.type === 'in');
        [actualStart, actualEnd] = await this.correctedTimes(actor.tenantId, visit, input, clockIn);
      } else if (
        input.action === 'accepted' &&
        !(events.some((e) => e.type === 'in') && events.some((e) => e.type === 'out'))
      ) {
        throw new ValidationError('Without both clock times, record the actual times instead');
      } else if (input.action === 'notWorked' && events.length > 0) {
        throw new ValidationError('The caregiver clocked in, so correct the times instead');
      }
      await this.records.create(this.reviews, actor, {
        visitId,
        caregiverId: visit.caregiverId,
        action: input.action,
        reason: input.reason.trim(),
        actualStart,
        actualEnd,
      });
      if (visit.status === 'in_progress' && input.action === 'corrected') {
        await this.scheduling.progress(actor, visitId, 'completed');
      }
      return this.detail(actor, visitId);
    });
  }

  /** Every finished visit in a range with what was worked. Read by timesheets and billing. */
  async worked(tenantId: string, from: string, to: string): Promise<WorkedVisit[]> {
    const checked = await this.check(tenantId, from, to);
    return checked.map(({ visit, outcome }) => ({
      visitId: visit.id,
      caregiverId: visit.caregiverId,
      assignedAs: visit.assignedAs,
      clientId: visit.clientId,
      date: visit.date,
      status: visit.status,
      verificationAction: outcome.review?.action ?? null,
      scheduledMinutes: visit.endMinute - visit.startMinute,
      actualMinutes: outcome.actualMinutes,
      state: outcome.state,
    }));
  }

  private async check(tenantId: string, from: string, to: string): Promise<CheckedVisit[]> {
    const visits = await this.scheduling.inRange(tenantId, from, to);
    return this.checkVisits(tenantId, visits);
  }

  private async checkVisits(tenantId: string, visits: readonly Visit[]): Promise<CheckedVisit[]> {
    if (visits.length === 0) {
      return [];
    }
    const ids = visits.map((visit) => visit.id);
    const events = await this.events(tenantId, ids);
    const reviews = await this.reviews.store.list(tenantId, { where: { visitId: ids } });
    const now = this.records.now();
    const tolerance = await this.tolerance(tenantId);
    const views = await this.scheduling.views(tenantId, visits, null);
    const checked: CheckedVisit[] = [];
    for (const view of views) {
      const planned: Planned = {
        start: await this.clock.toInstant(tenantId, { date: view.date, minute: view.startMinute }),
        end: await this.clock.toInstant(tenantId, { date: view.date, minute: view.endMinute }),
        assigned: view.caregiverId !== null,
        status: view.status,
      };
      checked.push({
        visit: view,
        outcome: outcomeOf(
          planned,
          events.filter((event) => event.visitId === view.id),
          reviews.filter((review) => review.visitId === view.id),
          now,
          tolerance,
        ),
      });
    }
    return checked.filter(({ visit }) => visit.status !== 'cancelled');
  }

  private events(tenantId: string, visitIds: string[]): Promise<ClockEvent[]> {
    return this.clocks.store.list(tenantId, {
      where: { visitId: visitIds },
      orderBy: 'occurredAt',
    });
  }

  private async correctedTimes(
    tenantId: string,
    visit: Visit,
    input: { start: WallTime; end: WallTime },
    clockIn?: ClockEvent,
  ): Promise<[Date, Date]> {
    const near = (wall: WallTime) =>
      wall.date >= addDays(visit.date, -1) && wall.date <= addDays(visit.date, 2);
    if (!near(input.start) || !near(input.end)) {
      throw new ValidationError('The times must be close to the visit date');
    }
    const inputStart = await this.clock.toInstant(tenantId, input.start);
    if (clockIn) {
      const [recordedText, inputText] = await Promise.all([
        this.clock.text(tenantId, clockIn.occurredAt),
        this.clock.text(tenantId, inputStart),
      ]);
      if (recordedText !== inputText) {
        throw new ValidationError('The recorded clock-in time cannot be changed');
      }
    }
    const start = clockIn ? clockIn.occurredAt : inputStart;
    const end = await this.clock.toInstant(tenantId, input.end);
    const length = (end.getTime() - start.getTime()) / 60_000;
    if (length <= 0 || length > LONGEST_MINUTES) {
      throw new ValidationError('The end must be after the start, within 36 hours');
    }
    if (end > this.records.now()) {
      throw new ValidationError('The times cannot be in the future');
    }
    const [person] = visit.caregiverId
      ? await this.caregivers.facts(tenantId, [visit.caregiverId])
      : [];
    if (!person) {
      throw new ValidationError('Assign the caregiver who did the visit first');
    }
    return [start, end];
  }
}
