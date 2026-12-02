import type { CaregiverLookup, ClientLookup } from '../../../shared/application/ports.js';
import { authorize, type Kind, type Records } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { addDays, daysBetween, MINUTES_PER_DAY } from '../../../shared/eligibility/dates.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import type { SchedulingService } from '../../scheduling/application/scheduling-service.js';
import type { Visit } from '../../scheduling/domain/visit.js';
import type { ClockEvent, VisitNote } from '../domain/clock-event.js';

export type ClockView = { type: 'in' | 'out'; at: string };

export type OwnVisit = {
  id: string;
  date: string;
  startMinute: number;
  endMinute: number;
  status: Visit['status'];
  service: string | null;
  clientName: string;
  address: string;
};

export type OwnVisitDetail = OwnVisit & {
  instructions: string | null;
  /** How to get in. Shown only until the visit is done. */
  accessNotes: string | null;
  clock: ClockView[];
  notes: Array<{ id: string; body: string; at: string }>;
  canClockIn: boolean;
  canClockOut: boolean;
};

/** Days after the visit during which a forgotten clock-out may still be recorded. */
const CLOCK_OUT_GRACE_DAYS = 1;

/** A caregiver's own schedule, clock and notes. No location is ever recorded. */
export class VisitWorkService {
  constructor(
    private readonly clocks: Kind<ClockEvent>,
    private readonly notes: Kind<VisitNote>,
    private readonly scheduling: SchedulingService,
    private readonly caregivers: CaregiverLookup,
    private readonly clients: ClientLookup,
    private readonly records: Records,
    private readonly clock: AgencyClock,
  ) {}

  /** The caregiver behind the signed-in account, from the account alone. */
  async self(actor: ActorContext): Promise<{ id: string; name: string }> {
    const person = await this.caregivers.findByUser(actor.tenantId, actor.actorId);
    if (!person?.active) {
      throw new ConflictError(
        'NO_CAREGIVER_RECORD',
        'Your account is not linked to an active caregiver. Ask your agency office.',
      );
    }
    return person;
  }

  async schedule(actor: ActorContext, from: string | null) {
    authorize(actor, P.selfService.schedule.read);
    const me = await this.self(actor);
    const { date: today } = await this.clock.now(actor.tenantId);
    const start = from ?? today;
    const visits = await this.scheduling.ownVisits(
      actor.tenantId,
      me.id,
      start,
      addDays(start, 13),
    );
    return { name: me.name, today, from: start, visits: await this.brief(actor.tenantId, visits) };
  }

  async visit(actor: ActorContext, id: string): Promise<OwnVisitDetail> {
    authorize(actor, P.selfService.schedule.read);
    const me = await this.self(actor);
    return this.detail(actor, await this.own(actor, me.id, id));
  }

  /** Safe to repeat: a second press, or a retry after a lost reply, changes nothing. */
  clockIn(actor: ActorContext, id: string): Promise<OwnVisitDetail> {
    return this.press(actor, id, 'in');
  }

  clockOut(actor: ActorContext, id: string): Promise<OwnVisitDetail> {
    return this.press(actor, id, 'out');
  }

  async addNote(actor: ActorContext, id: string, body: string): Promise<OwnVisitDetail> {
    authorize(actor, P.selfService.notes.create);
    const me = await this.self(actor);
    const visit = await this.own(actor, me.id, id);
    if (visit.status === 'scheduled') {
      const { date } = await this.clock.now(actor.tenantId);
      if (date < visit.date) {
        throw new ValidationError('Notes can be added from the day of the visit');
      }
    }
    await this.records.create(this.notes, actor, { visitId: id, caregiverId: me.id, body });
    return this.detail(actor, visit);
  }

  /** For the office: what was scheduled stays beside what happened. */
  async evidence(actor: ActorContext, visitId: string) {
    authorize(actor, P.verification.clock.read);
    if (!(await this.scheduling.find(actor.tenantId, visitId))) {
      throw new NotFoundError('Visit', visitId);
    }
    const events = await this.events(actor.tenantId, visitId);
    const notes = actor.permissions.includes(P.verification.notes.read)
      ? await this.noteViews(actor.tenantId, visitId)
      : [];
    return {
      clock: await Promise.all(
        events.map(async (event) => ({
          type: event.type,
          at: await this.clock.text(actor.tenantId, event.occurredAt),
          scheduledDate: event.scheduledDate,
          scheduledStartMinute: event.scheduledStartMinute,
          scheduledEndMinute: event.scheduledEndMinute,
        })),
      ),
      actualMinutes: this.actualMinutes(events),
      notes,
    };
  }

  private press(actor: ActorContext, id: string, type: 'in' | 'out'): Promise<OwnVisitDetail> {
    authorize(actor, P.selfService.visits.clock);
    return this.records.run(async () => {
      const me = await this.self(actor);
      await this.own(actor, me.id, id);
      const visit = await this.scheduling.lockVisit(actor.tenantId, id);
      if (visit.caregiverId !== me.id) {
        throw new NotFoundError('Visit', id);
      }
      const events = await this.events(actor.tenantId, id);
      if (events.some((event) => event.type === type)) {
        return this.detail(actor, visit);
      }
      const now = await this.clock.now(actor.tenantId);
      const reason =
        type === 'in'
          ? this.whyNotIn(visit, now.date, now.minute)
          : this.whyNotOut(visit, now.date);
      if (reason) {
        throw new ValidationError(reason);
      }
      await this.records.create(this.clocks, actor, {
        visitId: id,
        caregiverId: me.id,
        type,
        occurredAt: this.records.now(),
        scheduledDate: visit.date,
        scheduledStartMinute: visit.startMinute,
        scheduledEndMinute: visit.endMinute,
      });
      await this.scheduling.progress(actor, id, type === 'in' ? 'in_progress' : 'completed');
      return this.detail(actor, await this.scheduling.lockVisit(actor.tenantId, id));
    });
  }

  private whyNotIn(visit: Visit, today: string, minute: number): string | null {
    if (visit.status !== 'scheduled') {
      return `This visit is ${visit.status.replace('_', ' ')}`;
    }
    if (today < visit.date) {
      return 'You can clock in on the day of the visit';
    }
    if (daysBetween(visit.date, today) * MINUTES_PER_DAY + minute >= visit.endMinute) {
      return 'This visit is over. Ask the office to record your time.';
    }
    return null;
  }

  private whyNotOut(visit: Visit, today: string): string | null {
    if (visit.status !== 'in_progress') {
      return 'Clock in first';
    }
    const lastDay = addDays(visit.date, Math.floor((visit.endMinute - 1) / MINUTES_PER_DAY));
    if (today > addDays(lastDay, CLOCK_OUT_GRACE_DAYS)) {
      return 'It is too late to clock out. Ask the office to record your time.';
    }
    return null;
  }

  /** Anything not published to this caregiver does not exist for them. */
  private async own(actor: ActorContext, caregiverId: string, id: string): Promise<Visit> {
    const visit = await this.scheduling.find(actor.tenantId, id);
    if (
      !visit ||
      visit.caregiverId !== caregiverId ||
      !visit.publishedAt ||
      visit.status === 'cancelled'
    ) {
      throw new NotFoundError('Visit', id);
    }
    return visit;
  }

  private async brief(tenantId: string, visits: readonly Visit[]): Promise<OwnVisit[]> {
    const views = await this.scheduling.views(tenantId, visits, null);
    return views.map((visit) => ({
      id: visit.id,
      date: visit.date,
      startMinute: visit.startMinute,
      endMinute: visit.endMinute,
      status: visit.status,
      service: visit.service,
      clientName: visit.clientName,
      address: visit.address,
    }));
  }

  private async detail(actor: ActorContext, visit: Visit): Promise<OwnVisitDetail> {
    const [brief] = await this.brief(actor.tenantId, [visit]);
    const events = await this.events(actor.tenantId, visit.id);
    const now = await this.clock.now(actor.tenantId);
    const current =
      visit.status === 'in_progress' || (visit.status === 'scheduled' && visit.date >= now.date);
    const [place] = current
      ? await this.clients.locations(actor.tenantId, [visit.locationId])
      : [undefined];
    return {
      ...(brief as OwnVisit),
      instructions: visit.instructions,
      accessNotes: place?.accessNotes ?? null,
      clock: await Promise.all(
        events.map(async (event) => ({
          type: event.type,
          at: await this.clock.text(actor.tenantId, event.occurredAt),
        })),
      ),
      notes: await this.noteViews(actor.tenantId, visit.id),
      canClockIn: this.whyNotIn(visit, now.date, now.minute) === null,
      canClockOut: this.whyNotOut(visit, now.date) === null,
    };
  }

  private events(tenantId: string, visitId: string): Promise<ClockEvent[]> {
    return this.clocks.store.list(tenantId, { where: { visitId }, orderBy: 'occurredAt' });
  }

  private async noteViews(tenantId: string, visitId: string) {
    const notes = await this.notes.store.list(tenantId, { where: { visitId } });
    return Promise.all(
      notes.map(async (note) => ({
        id: note.id,
        body: note.body,
        at: await this.clock.text(tenantId, note.createdAt),
      })),
    );
  }

  private actualMinutes(events: readonly ClockEvent[]): number | null {
    const start = events.find((event) => event.type === 'in');
    const end = events.find((event) => event.type === 'out');
    return start && end
      ? Math.round((end.occurredAt.getTime() - start.occurredAt.getTime()) / 60_000)
      : null;
  }
}
