import type {
  AffectedVisit,
  CaregiverLookup,
  ClientLookup,
  FutureVisits,
} from '../../../shared/application/ports.js';
import { authorize, type Kind, type Records } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { addDays, daysBetween, weekStart } from '../../../shared/eligibility/dates.js';
import type { Eligibility } from '../../../shared/eligibility/policy.js';
import {
  ConcurrentModificationError,
  ConflictError,
  DomainError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import {
  assertTimes,
  OVERRIDABLE,
  termsChanged,
  type Scope,
  type Visit,
  type VisitSeries,
  type VisitTerms,
} from '../domain/visit.js';
import { engagementOn, type Board, type Problem } from './board.js';
import type { VisitChange } from './ports.js';
import type { Generated, SeriesGenerator } from './series-generator.js';
import { OPEN, type Assignment, type Via, type VisitEditor } from './visit-editor.js';
import type { VisitNotices } from './visit-notices.js';

export type VisitView = Visit & {
  clientName: string;
  caregiverName: string | null;
  locationLabel: string;
  address: string;
  problems: Problem[];
};

export type CreateVisit = VisitTerms & {
  clientId: string;
  date: string;
  caregiverId: string | null;
  overrideReason: string | null;
};

export type CreateSeries = VisitTerms & {
  clientId: string;
  caregiverId: string | null;
  weekdays: number[];
  startsOn: string;
  endsOn: string | null;
};

export type UpdateVisit = VisitTerms & {
  date: string;
  caregiverId: string | null;
  scope: Scope;
  overrideReason: string | null;
  version: number;
};

export type CheckVisit = Pick<Visit, 'clientId' | 'date' | 'startMinute' | 'endMinute'> & {
  visitId: string | null;
  caregiverId: string;
};

export type CheckResult = Eligibility & {
  engagement: 'employee' | 'contractor' | null;
  overridable: boolean;
};

export type BulkResult = {
  changed: number;
  leftOpen: Array<{ date: string; reason: string }>;
};

export type PublishSummary = {
  weekStart: string;
  ready: number;
  open: number;
  alreadyPublished: number;
  caregivers: number;
  unreachable: string[];
  conflicts: Array<{ visitId: string; date: string; clientName: string; message: string }>;
};

function inOrder(a: Visit, b: Visit): number {
  return a.date.localeCompare(b.date) || a.startMinute - b.startMinute || a.id.localeCompare(b.id);
}

const MAX_SERIES_DAYS = 2 * 366;

export class SchedulingService implements FutureVisits {
  constructor(
    private readonly editor: VisitEditor,
    private readonly seriesKind: Kind<VisitSeries>,
    private readonly generator: SeriesGenerator,
    private readonly notices: VisitNotices,
    private readonly records: Records,
    private readonly clients: ClientLookup,
    private readonly caregivers: CaregiverLookup,
    private readonly clock: AgencyClock,
  ) {}

  async week(actor: ActorContext, date: string | null) {
    authorize(actor, P.scheduling.visits.read);
    const now = await this.clock.now(actor.tenantId);
    const from = weekStart(date ?? now.date);
    const to = addDays(from, 6);
    const visits = await this.editor.kind.store.list(actor.tenantId, {
      between: { field: 'date', from, to },
    });
    visits.sort(inOrder);
    const board = await this.editor.board(actor.tenantId, {
      from,
      to,
      clientIds: visits.map((visit) => visit.clientId),
    });
    return {
      weekStart: from,
      today: now.date,
      visits: await this.views(actor.tenantId, visits, board),
    };
  }

  async get(actor: ActorContext, id: string): Promise<VisitView> {
    authorize(actor, P.scheduling.visits.read);
    return this.view(await this.records.require(this.editor.kind, actor.tenantId, id));
  }

  /** A client's visits, newest first. */
  async forClientPage(
    actor: ActorContext,
    clientId: string,
    query: { page: number; pageSize: number },
  ) {
    authorize(actor, P.scheduling.visits.read);
    const result = await this.editor.kind.store.page(actor.tenantId, {
      ...query,
      where: { clientId },
      orderBy: 'date',
      direction: 'desc',
    });
    return {
      totalItems: result.totalItems,
      items: await this.views(actor.tenantId, result.items, null),
    };
  }

  /** People who can be put on a visit, for the form. */
  async people(actor: ActorContext) {
    authorize(actor, P.scheduling.assignments.read);
    const { date } = await this.clock.now(actor.tenantId);
    const facts = await this.caregivers.facts(actor.tenantId);
    return facts
      .filter((item) => item.active)
      .map((item) => ({ id: item.id, name: item.name, engagement: engagementOn(item, date) }));
  }

  async check(actor: ActorContext, input: CheckVisit): Promise<CheckResult> {
    authorize(actor, P.scheduling.assignments.read);
    const board = await this.editor.board(actor.tenantId, {
      from: input.date,
      to: input.date,
      clientIds: [input.clientId],
    });
    const caregiver = board.caregivers.get(input.caregiverId);
    const result = board.check({ ...input, id: input.visitId }, input.caregiverId);
    const blocks = result.findings.filter((finding) => finding.severity === 'block');
    return {
      ...result,
      engagement: caregiver ? engagementOn(caregiver, input.date) : null,
      overridable:
        blocks.length > 0 && blocks.every((finding) => OVERRIDABLE.includes(finding.code)),
    };
  }

  create(actor: ActorContext, input: CreateVisit): Promise<VisitView> {
    authorize(actor, P.scheduling.visits.create);
    const { caregiverId, overrideReason, ...terms } = input;
    if (caregiverId) {
      authorize(actor, P.scheduling.assignments.assign);
    }
    assertTimes(terms);
    return this.records.run(async () => {
      await this.assertBookable(actor.tenantId, input);
      const { date: today } = await this.clock.now(actor.tenantId);
      if (input.date < today) {
        throw new ValidationError('Choose today or a later date');
      }
      const visit = this.records.build<Visit>(actor, {
        ...terms,
        seriesId: null,
        seriesDate: null,
        isException: false,
        status: 'scheduled',
        publishedAt: null,
        escalatedAt: null,
        cancelReason: null,
        ...OPEN,
      });
      if (caregiverId) {
        await this.editor.lockCaregiver(actor.tenantId, caregiverId);
        const board = await this.boardFor([visit]);
        Object.assign(
          visit,
          this.editor.decide(actor, board, visit, caregiverId, 'assign', overrideReason),
        );
      }
      await this.editor.kind.store.insert(visit);
      await this.records.note(actor, 'scheduling.visit.created', 'Visit', visit.id);
      if (visit.overrideReason) {
        await this.records.note(
          actor,
          'scheduling.assignment.overridden',
          'Visit',
          visit.id,
          visit.overrideCodes,
        );
      }
      return this.view(visit);
    });
  }

  createSeries(actor: ActorContext, input: CreateSeries): Promise<Generated & { id: string }> {
    authorize(actor, P.scheduling.series.create);
    if (input.caregiverId) {
      authorize(actor, P.scheduling.assignments.assign);
    }
    assertTimes(input);
    if (input.endsOn !== null && input.endsOn < input.startsOn) {
      throw new ValidationError('The end date is before the start date');
    }
    if (input.endsOn !== null && daysBetween(input.startsOn, input.endsOn) > MAX_SERIES_DAYS) {
      throw new ValidationError(
        'A series can run for up to two years; leave the end blank instead',
      );
    }
    return this.records.run(async () => {
      await this.assertBookable(actor.tenantId, input);
      const { date: today } = await this.clock.now(actor.tenantId);
      if (input.startsOn < today) {
        throw new ValidationError('Choose today or a later date');
      }
      if (input.caregiverId) {
        await this.assertSeriesCaregiver(actor.tenantId, input.caregiverId, input.startsOn);
      }
      return this.startSeries(actor, input);
    });
  }

  update(
    actor: ActorContext,
    id: string,
    input: UpdateVisit,
  ): Promise<{ visit: VisitView } & BulkResult> {
    authorize(actor, P.scheduling.visits.update);
    const { scope, version, overrideReason, caregiverId, date, ...terms } = input;
    assertTimes(terms);
    return this.records.run(async () => {
      // Read first to learn the series, which is always locked before its visits.
      const seen = await this.records.require(this.editor.kind, actor.tenantId, id);
      const series = scope === 'this' ? null : await this.lockSeries(actor, seen);
      const visit = await this.editor.lock(actor.tenantId, id);
      const { date: today } = await this.clock.now(actor.tenantId);
      if (visit.version !== version) {
        throw new ConcurrentModificationError('Visit', id);
      }
      this.editor.assertEditable(visit, today);
      await this.editor.assertLocation(actor.tenantId, visit.clientId, input.locationId);
      if (caregiverId !== visit.caregiverId) {
        authorize(actor, P.scheduling.assignments.assign);
      }
      if (!series) {
        if (date < today) {
          throw new ValidationError('Choose today or a later date');
        }
        const after = await this.updateOne(
          actor,
          visit,
          { ...terms, date },
          caregiverId,
          overrideReason,
        );
        return { visit: await this.view(after), changed: 1, leftOpen: [] };
      }
      if (date !== visit.date) {
        throw new ValidationError('Only a single visit can move to another date');
      }
      if (caregiverId && caregiverId !== series.caregiverId) {
        await this.assertSeriesCaregiver(actor.tenantId, caregiverId, visit.date);
      }
      const result = await this.updateMany(actor, series, visit, scope, terms, caregiverId, today);
      const after = await this.records.require(this.editor.kind, actor.tenantId, id);
      return { visit: await this.view(after), ...result };
    });
  }

  cancel(
    actor: ActorContext,
    id: string,
    input: { reason: string; scope: Scope; version: number },
  ): Promise<BulkResult> {
    authorize(actor, P.scheduling.visits.cancel);
    return this.records.run(async () => {
      const seen = await this.records.require(this.editor.kind, actor.tenantId, id);
      const series = input.scope === 'this' ? null : await this.lockSeries(actor, seen);
      const visit = await this.editor.lock(actor.tenantId, id);
      const { date: today } = await this.clock.now(actor.tenantId);
      if (visit.version !== input.version) {
        throw new ConcurrentModificationError('Visit', id);
      }
      this.editor.assertEditable(visit, today);
      const patch = { status: 'cancelled' as const, cancelReason: input.reason.trim() };
      if (!series) {
        await this.editor.save(
          actor,
          visit,
          { ...patch, isException: visit.seriesId !== null },
          'cancelled',
        );
        return { changed: 1, leftOpen: [] };
      }
      const from = input.scope === 'all' ? today : this.splitDate(visit);
      const targets = await this.upcoming(actor.tenantId, series.id, from, today, true);
      const batch: VisitChange[] = [];
      for (const target of targets) {
        await this.editor.save(actor, target, patch, 'cancelled', batch);
      }
      await this.notices.changedTogether(batch);
      await this.endSeries(actor, series, addDays(from, -1));
      return { changed: targets.length, leftOpen: [] };
    });
  }

  async publishSummary(actor: ActorContext, date: string): Promise<PublishSummary> {
    authorize(actor, P.scheduling.publication.publish);
    return (await this.publishable(actor.tenantId, date)).summary;
  }

  publish(actor: ActorContext, date: string): Promise<PublishSummary> {
    authorize(actor, P.scheduling.publication.publish);
    return this.records.run(async () => {
      const first = await this.publishable(actor.tenantId, date);
      // Lock in one order, then judge again on what is now held still.
      for (const id of first.ready.map((visit) => visit.id).sort()) {
        await this.editor.lock(actor.tenantId, id);
      }
      const { summary, ready } = await this.publishable(actor.tenantId, date);
      if (summary.conflicts.length > 0) {
        throw new ConflictError(
          'PUBLISH_CONFLICTS',
          `Resolve ${summary.conflicts.length} conflicts before publishing`,
        );
      }
      const locked = new Set(first.ready.map((visit) => visit.id));
      const publishing = ready.filter((visit) => locked.has(visit.id));
      const now = this.records.now();
      for (const visit of publishing) {
        // Written directly: the week gets one message, not one per visit.
        await this.records.change(
          this.editor.kind,
          actor,
          visit.id,
          visit.version,
          { publishedAt: now },
          'published',
        );
      }
      const told = publishing.filter((visit) => visit.caregiverId);
      const unreachable = await this.notices.published(actor.tenantId, told.sort(inOrder));
      return { ...summary, unreachable };
    });
  }

  // --- for other modules -------------------------------------------------------------------

  /** Coverage proposes; this commits. The visit is published so the caregiver is told. */
  async commitAssignment(
    actor: ActorContext,
    visitId: string,
    caregiverId: string,
    via: Via,
    overrideReason: string | null = null,
  ): Promise<Visit> {
    return this.records.run(async () => {
      const visit = await this.editor.lock(actor.tenantId, visitId);
      const { date: today } = await this.clock.now(actor.tenantId);
      this.editor.assertEditable(visit, today);
      if (visit.caregiverId) {
        throw new ConflictError('ALREADY_COVERED', 'Someone is already assigned to this visit');
      }
      await this.editor.lockCaregiver(actor.tenantId, caregiverId);
      const board = await this.boardFor([visit]);
      this.assertClientActive(board, visit.clientId);
      const assignment = this.editor.decide(actor, board, visit, caregiverId, via, overrideReason);
      return this.editor.save(
        actor,
        visit,
        {
          ...assignment,
          publishedAt: visit.publishedAt ?? this.records.now(),
          isException: visit.seriesId !== null,
        },
        'assigned',
      );
    });
  }

  /** Takes the caregiver off and leaves the visit open. */
  async release(actor: ActorContext, visitId: string): Promise<Visit> {
    return this.records.run(async () => {
      const visit = await this.editor.lock(actor.tenantId, visitId);
      const { date: today } = await this.clock.now(actor.tenantId);
      this.editor.assertEditable(visit, today);
      return this.editor.save(
        actor,
        visit,
        { ...OPEN, isException: visit.seriesId !== null },
        'released',
      );
    });
  }

  async escalate(actor: ActorContext, visitId: string): Promise<void> {
    const visit = await this.editor.lock(actor.tenantId, visitId);
    if (visit.status === 'scheduled' && !visit.caregiverId && !visit.escalatedAt) {
      await this.records.change(
        this.editor.kind,
        actor,
        visit.id,
        visit.version,
        { escalatedAt: this.records.now() },
        'escalated',
      );
    }
  }

  async clearEscalation(actor: ActorContext, visitId: string): Promise<void> {
    const visit = await this.editor.lock(actor.tenantId, visitId);
    if (visit.escalatedAt) {
      await this.records.change(
        this.editor.kind,
        actor,
        visit.id,
        visit.version,
        { escalatedAt: null },
        'escalationCleared',
      );
    }
  }

  /** Moves a visit along as it is worked. */
  async progress(
    actor: ActorContext,
    visitId: string,
    status: 'in_progress' | 'completed',
  ): Promise<void> {
    const visit = await this.editor.lock(actor.tenantId, visitId);
    await this.records.change(
      this.editor.kind,
      actor,
      visit.id,
      visit.version,
      { status },
      status === 'completed' ? 'completed' : 'started',
    );
  }

  /** Every visit dated in a range, in order. */
  async inRange(tenantId: string, from: string, to: string): Promise<Visit[]> {
    const visits = await this.editor.kind.store.list(tenantId, {
      between: { field: 'date', from, to },
    });
    return visits.sort(inOrder);
  }

  lockVisit(tenantId: string, id: string): Promise<Visit> {
    return this.editor.lock(tenantId, id);
  }

  boardFor(visits: readonly Visit[]): Promise<Board> {
    const dates = visits.map((visit) => visit.date).sort();
    return this.editor.board(visits[0]?.tenantId as string, {
      from: dates[0] as string,
      to: dates.at(-1) as string,
      clientIds: visits.map((visit) => visit.clientId),
    });
  }

  async find(tenantId: string, id: string): Promise<Visit | null> {
    return this.editor.kind.store.find(tenantId, id);
  }

  /** Upcoming visits with nobody on them, or with something wrong. */
  async needingCover(tenantId: string): Promise<VisitView[]> {
    const { date: today } = await this.clock.now(tenantId);
    const visits = await this.editor.kind.store.list(tenantId, {
      where: { status: 'scheduled' },
      between: { field: 'date', from: today, to: addDays(today, 28) },
    });
    visits.sort(inOrder);
    if (visits.length === 0) {
      return [];
    }
    const views = await this.views(tenantId, visits, await this.boardFor(visits));
    return views.filter((visit) => !visit.caregiverId || visit.problems.length > 0);
  }

  /** A caregiver's own visits: only those published, and only theirs. */
  ownVisits(tenantId: string, caregiverId: string, from: string, to: string): Promise<Visit[]> {
    return this.editor.kind.store
      .list(tenantId, {
        where: { caregiverId, status: ['scheduled', 'in_progress', 'completed'] },
        between: { field: 'date', from, to },
        orderBy: 'date',
      })
      .then((visits) => visits.filter((visit) => visit.publishedAt).sort(inOrder));
  }

  /** Clients this caregiver has already visited. */
  async knownClients(tenantId: string, clientId: string): Promise<Set<string>> {
    const visits = await this.editor.kind.store.list(tenantId, {
      where: { clientId, status: 'completed' },
    });
    return new Set(visits.map((visit) => visit.caregiverId).filter((id) => id !== null));
  }

  forClient(tenantId: string, clientId: string, fromDate: string): Promise<AffectedVisit[]> {
    return this.affected(tenantId, { clientId }, fromDate);
  }

  forCaregiver(tenantId: string, caregiverId: string, fromDate: string, toDate: string) {
    // Also the evening before, whose visit may run past midnight.
    return this.affected(tenantId, { caregiverId }, addDays(fromDate, -1), toDate).then((items) =>
      items.filter((item) => item.date >= fromDate || item.endMinute > 1440),
    );
  }

  extendSeries(tenantId: string, seriesId: string): Promise<void> {
    return this.generator.extend(tenantId, seriesId);
  }

  async views(
    tenantId: string,
    visits: readonly Visit[],
    board: Board | null,
  ): Promise<VisitView[]> {
    const clients = await this.clients.facts(
      tenantId,
      visits.map((visit) => visit.clientId),
    );
    const places = await this.clients.locations(
      tenantId,
      visits.map((visit) => visit.locationId),
    );
    const people = await this.caregivers.facts(tenantId, [
      ...new Set(visits.map((visit) => visit.caregiverId).filter((id) => id !== null)),
    ]);
    const { date: today } = await this.clock.now(tenantId);
    return visits.map((visit) => {
      const place = places.find((item) => item.id === visit.locationId);
      return {
        ...visit,
        clientName: clients.find((item) => item.id === visit.clientId)?.name ?? '',
        caregiverName: people.find((item) => item.id === visit.caregiverId)?.name ?? null,
        locationLabel: place?.label ?? '',
        address: place?.address ?? '',
        // A day gone by is history, not a problem to solve.
        problems: board && visit.date >= today ? board.problems(visit) : [],
      };
    });
  }

  // --- internals ---------------------------------------------------------------------------

  private async view(visit: Visit): Promise<VisitView> {
    const [view] = await this.views(visit.tenantId, [visit], await this.boardFor([visit]));
    return view as VisitView;
  }

  private async assertBookable(
    tenantId: string,
    input: { clientId: string; locationId: string },
  ): Promise<void> {
    // Held so the client's status cannot change while visits are added.
    if (!(await this.clients.lock(tenantId, input.clientId))) {
      throw new ValidationError('Unknown client');
    }
    const [client] = await this.clients.facts(tenantId, [input.clientId]);
    if (!client?.active) {
      throw new ValidationError(
        `Visits cannot be added while the client is ${client?.statusLabel}`,
      );
    }
    await this.editor.assertLocation(tenantId, input.clientId, input.locationId);
  }

  private assertClientActive(board: Board, clientId: string): void {
    const client = board.client(clientId);
    if (!client?.active) {
      throw new ValidationError(`The client is ${client?.statusLabel ?? 'unknown'}`);
    }
  }

  private async assertSeriesCaregiver(tenantId: string, id: string, date: string): Promise<void> {
    const [person] = await this.caregivers.facts(tenantId, [id]);
    if (!person) {
      throw new ValidationError('Unknown caregiver');
    }
    if (engagementOn(person, date) === 'contractor') {
      throw new ConflictError(
        'OFFER_REQUIRED',
        'Contractors must accept an offer before they are assigned',
      );
    }
  }

  private async startSeries(
    actor: ActorContext,
    input: CreateSeries,
  ): Promise<Generated & { id: string; series: VisitSeries }> {
    const series = await this.records.create(this.seriesKind, actor, {
      clientId: input.clientId,
      locationId: input.locationId,
      caregiverId: input.caregiverId,
      weekdays: [...new Set(input.weekdays)].sort(),
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      service: input.service,
      instructions: input.instructions,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      generatedThrough: null,
    });
    const generated = await this.generator.generate(actor, series);
    await this.generator.scheduleExtension(actor.tenantId, series.id, this.records.now());
    return { id: series.id, series, ...generated };
  }

  private async lockSeries(actor: ActorContext, visit: Visit): Promise<VisitSeries> {
    authorize(actor, P.scheduling.series.update);
    const series = visit.seriesId
      ? await this.seriesKind.store.lock(actor.tenantId, visit.seriesId)
      : null;
    if (!series) {
      throw new ValidationError('This visit is not part of a series');
    }
    return series;
  }

  private splitDate(visit: Visit): string {
    return visit.seriesDate ?? visit.date;
  }

  private async endSeries(actor: ActorContext, series: VisitSeries, last: string): Promise<void> {
    const fresh = await this.records.require(this.seriesKind, actor.tenantId, series.id);
    if (fresh.endsOn === null || fresh.endsOn > last) {
      await this.records.change(
        this.seriesKind,
        actor,
        series.id,
        fresh.version,
        { endsOn: last },
        'ended',
      );
    }
  }

  /** Visits of a series still to come, locked in date order. */
  private async upcoming(
    tenantId: string,
    seriesId: string,
    from: string,
    today: string,
    includeExceptions: boolean,
  ): Promise<Visit[]> {
    const found = await this.editor.kind.store.list(tenantId, {
      where: { seriesId, status: 'scheduled' },
      between: { field: 'seriesDate', from },
      orderBy: 'seriesDate',
    });
    const locked: Visit[] = [];
    for (const { id } of found) {
      const visit = await this.editor.kind.store.lock(tenantId, id);
      if (
        visit?.status === 'scheduled' &&
        visit.date >= today &&
        (includeExceptions || !visit.isException)
      ) {
        locked.push(visit);
      }
    }
    return locked;
  }

  private async updateOne(
    actor: ActorContext,
    visit: Visit,
    terms: VisitTerms & { date: string },
    caregiverId: string | null,
    overrideReason: string | null,
  ): Promise<Visit> {
    const next = { ...visit, ...terms };
    const changedTerms = termsChanged(visit, next);
    const sameCaregiver = caregiverId === visit.caregiverId;
    let assignment: Partial<Assignment> = {};
    if (!caregiverId) {
      assignment = OPEN;
    } else if (!sameCaregiver || changedTerms) {
      if (sameCaregiver && visit.assignedAs === 'contractor') {
        throw new ConflictError(
          'OFFER_REQUIRED',
          'The contractor accepted different details. Make the visit open and send a new offer.',
        );
      }
      await this.editor.lockCaregiver(actor.tenantId, caregiverId);
      const board = await this.boardFor([visit, next]);
      if (!sameCaregiver) {
        this.assertClientActive(board, visit.clientId);
      }
      // An override already given for this person still stands for the same problems.
      const reason = overrideReason ?? (sameCaregiver ? visit.overrideReason : null);
      assignment = this.editor.decide(actor, board, next, caregiverId, 'assign', reason);
    }
    return this.editor.save(actor, visit, {
      ...terms,
      ...assignment,
      isException: visit.isException || visit.seriesId !== null,
    });
  }

  private async updateMany(
    actor: ActorContext,
    series: VisitSeries,
    visit: Visit,
    scope: Scope,
    terms: VisitTerms,
    caregiverId: string | null,
    today: string,
  ): Promise<BulkResult> {
    const from = scope === 'all' ? today : this.splitDate(visit);
    const targets = await this.upcoming(actor.tenantId, series.id, from, today, false);
    if (!targets.some((target) => target.id === visit.id)) {
      // The visit being edited always takes the change, even if edited alone before.
      targets.push(visit);
    }
    let seriesId = series.id;
    if (scope === 'future' && from > series.startsOn) {
      // From here on it is a new series, so the earlier part keeps its own history.
      const next = await this.records.create(this.seriesKind, actor, {
        ...terms,
        clientId: series.clientId,
        caregiverId,
        weekdays: series.weekdays,
        startsOn: from,
        endsOn: series.endsOn,
        generatedThrough: series.generatedThrough,
      });
      seriesId = next.id;
      await this.endSeries(actor, series, addDays(from, -1));
      await this.generator.scheduleExtension(actor.tenantId, next.id, this.records.now());
      // Visits edited on their own move across unchanged.
      const all = await this.editor.kind.store.list(actor.tenantId, {
        where: { seriesId: series.id },
        between: { field: 'seriesDate', from },
      });
      const changing = new Set(targets.map((target) => target.id));
      for (const other of all.filter((item) => !changing.has(item.id))) {
        await this.records.change(
          this.editor.kind,
          actor,
          other.id,
          other.version,
          { seriesId },
          'movedSeries',
        );
      }
    } else {
      await this.records.change(this.seriesKind, actor, series.id, series.version, {
        ...terms,
        caregiverId,
      });
    }

    if (caregiverId) {
      await this.editor.lockCaregiver(actor.tenantId, caregiverId);
    }
    const board = await this.boardFor(targets);
    const batch: VisitChange[] = [];
    const result: BulkResult = { changed: 0, leftOpen: [] };
    for (const target of targets) {
      const next: Visit = { ...target, ...terms, ...OPEN, seriesId };
      const contractorKept =
        target.assignedAs === 'contractor' &&
        target.caregiverId === caregiverId &&
        !termsChanged(target, next);
      if (contractorKept) {
        Object.assign(next, { caregiverId, assignedAs: 'contractor' });
      } else if (caregiverId) {
        try {
          Object.assign(
            next,
            this.editor.decide(actor, board, next, caregiverId, 'assign', target.overrideReason),
          );
        } catch (error) {
          if (!(error instanceof DomainError)) {
            throw error;
          }
          result.leftOpen.push({ date: target.date, reason: error.message });
        }
      }
      const patch = {
        ...terms,
        seriesId,
        caregiverId: next.caregiverId,
        assignedAs: next.assignedAs,
        overrideCodes: next.overrideCodes,
        overrideReason: next.overrideReason,
        overrideBy: next.overrideBy,
      };
      board.put(await this.editor.save(actor, target, patch, 'updated', batch));
      result.changed += 1;
    }
    await this.notices.changedTogether(batch);
    return result;
  }

  private async publishable(
    tenantId: string,
    date: string,
  ): Promise<{ summary: PublishSummary; ready: Visit[] }> {
    const from = weekStart(date);
    const to = addDays(from, 6);
    const { date: today } = await this.clock.now(tenantId);
    if (to < today) {
      throw new ValidationError('That week is over');
    }
    const visits = await this.editor.kind.store.list(tenantId, {
      where: { status: 'scheduled' },
      between: { field: 'date', from: from < today ? today : from, to },
    });
    const board = await this.editor.board(tenantId, { from, to });
    const views = await this.views(tenantId, visits, board);
    const pending = views.filter((visit) => !visit.publishedAt);
    const assigned = pending.filter((visit) => visit.caregiverId);
    const ids = [...new Set(assigned.map((visit) => visit.caregiverId as string))];
    const people = await this.caregivers.facts(tenantId, ids);
    return {
      ready: pending,
      summary: {
        weekStart: from,
        ready: assigned.length,
        open: views.filter((visit) => !visit.caregiverId).length,
        alreadyPublished: views.filter((visit) => visit.publishedAt && visit.caregiverId).length,
        caregivers: ids.length,
        unreachable: people.filter((person) => !person.userId).map((person) => person.name),
        conflicts: pending
          .filter((visit) => visit.problems.length > 0)
          .map((visit) => ({
            visitId: visit.id,
            date: visit.date,
            clientName: visit.clientName,
            message: visit.problems.map((problem) => problem.message).join('. '),
          })),
      },
    };
  }

  private async affected(
    tenantId: string,
    where: { clientId: string } | { caregiverId: string },
    from: string,
    to?: string,
  ): Promise<Array<AffectedVisit & { endMinute: number }>> {
    const visits = await this.editor.kind.store.list(tenantId, {
      where: { ...where, status: 'scheduled' },
      between: { field: 'date', from, ...(to ? { to } : {}) },
    });
    visits.sort(inOrder);
    const clients = await this.clients.facts(
      tenantId,
      visits.map((visit) => visit.clientId),
    );
    return visits.map((visit) => ({
      visitId: visit.id,
      date: visit.date,
      startMinute: visit.startMinute,
      endMinute: visit.endMinute,
      clientName: clients.find((client) => client.id === visit.clientId)?.name ?? '',
    }));
  }
}
