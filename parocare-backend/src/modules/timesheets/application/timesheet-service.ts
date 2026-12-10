import { authorize, type Kind, type Records } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import { centsFor } from '../../../shared/money.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import type { ReviewService, WorkedVisit } from '../../verification/application/review-service.js';
import {
  periodOf,
  recentPeriods,
  type Line,
  type Period,
  type PeriodKind,
  type Span,
} from '../domain/period.js';
import { addDays } from '../../../shared/eligibility/dates.js';
import { dayText } from '../../../shared/time/zoned.js';

export type PeriodSettings = (tenantId: string) => Promise<{ kind: PeriodKind; anchor: string }>;

export type PayRates = (tenantId: string) => Promise<
  Array<{
    caregiverId: string;
    name: string;
    type: 'employee' | 'contractor';
    startsOn: string;
    endsOn: string | null;
    payRateCents: number | null;
  }>
>;

export type Row = {
  caregiverId: string;
  name: string;
  engagement: 'employee' | 'contractor' | null;
  visits: number;
  scheduledMinutes: number;
  actualMinutes: number;
  needsReview: number;
  pending: number;
  /** Kept apart so employee and contractor pay are never added together. */
  employeePayableMinutes: number;
  contractorPayableMinutes: number;
  payRateCents: number | null;
  payCents: number | null;
};

export type PeriodView = Span & {
  id: string | null;
  status: 'open' | 'submitted' | 'approved';
  version: number;
  caregivers: number;
  actualMinutes: number;
  needsReview: number;
  pending: number;
};

const SHOWN = 8;

export class TimesheetService {
  constructor(
    private readonly periods: Kind<Period>,
    private readonly lines: Kind<Line>,
    private readonly reviews: ReviewService,
    private readonly rates: PayRates,
    private readonly settings: PeriodSettings,
    private readonly records: Records,
    private readonly clock: AgencyClock,
  ) {}

  async list(actor: ActorContext): Promise<PeriodView[]> {
    authorize(actor, P.timesheets.periods.read);
    const { kind, anchor } = await this.settings(actor.tenantId);
    const { date: today } = await this.clock.now(actor.tenantId);
    const spans = recentPeriods(today, kind, anchor, SHOWN);
    const stored = await this.periods.store.list(actor.tenantId, {
      between: { field: 'startsOn', from: spans.at(-1)?.startsOn as string },
    });
    // A stored period wins over the computed one it overlaps, if the setting changed since.
    const shown: Array<Span & { stored?: Period }> = [
      ...stored.map((period) => ({
        startsOn: period.startsOn,
        endsOn: period.endsOn,
        stored: period,
      })),
      ...spans.filter(
        (span) =>
          !stored.some(
            (period) => period.startsOn <= span.endsOn && span.startsOn <= period.endsOn,
          ),
      ),
    ].sort((a, b) => b.startsOn.localeCompare(a.startsOn));
    return Promise.all(
      shown.map(async (span) => {
        const rows = await this.rows(actor.tenantId, span);
        return {
          startsOn: span.startsOn,
          endsOn: span.endsOn,
          id: span.stored?.id ?? null,
          status: span.stored?.status ?? 'open',
          version: span.stored?.version ?? 0,
          caregivers: rows.length,
          actualMinutes: rows.reduce((total, row) => total + row.actualMinutes, 0),
          needsReview: rows.reduce((total, row) => total + row.needsReview, 0),
          pending: rows.reduce((total, row) => total + row.pending, 0),
        };
      }),
    );
  }

  /** A period's rows: frozen once approved, otherwise as the evidence stands now. */
  async detail(actor: ActorContext, span: Span) {
    authorize(actor, P.timesheets.periods.read);
    const stored = await this.find(actor.tenantId, span);
    const rows =
      stored?.status === 'approved'
        ? await this.frozen(actor.tenantId, stored)
        : await this.rows(actor.tenantId, span);
    const mayPay = actor.permissions.includes(P.timesheets.payables.read);
    return {
      ...span,
      id: stored?.id ?? null,
      status: stored?.status ?? ('open' as const),
      version: stored?.version ?? 0,
      submittedAt: stored?.submittedAt
        ? await this.clock.text(actor.tenantId, stored.submittedAt)
        : null,
      approvedAt: stored?.approvedAt
        ? await this.clock.text(actor.tenantId, stored.approvedAt)
        : null,
      rows: rows.map((row) => (mayPay ? row : { ...row, payRateCents: null, payCents: null })),
    };
  }

  submit(actor: ActorContext, span: Span): Promise<Period> {
    authorize(actor, P.timesheets.periods.submit);
    return this.records.run(async () => {
      await this.assertPeriod(actor.tenantId, span);
      const { date: today } = await this.clock.now(actor.tenantId);
      if (span.endsOn >= today) {
        throw new ValidationError(
          `This pay period isn't over yet. You can submit it from ${dayText(addDays(span.endsOn, 1))}.`,
        );
      }
      if (await this.find(actor.tenantId, span)) {
        throw new ConflictError('ALREADY_SUBMITTED', 'This pay period has already been submitted.');
      }
      await this.assertNothingToReview(actor.tenantId, span);
      return this.records.create(this.periods, actor, {
        ...span,
        status: 'submitted',
        submittedAt: this.records.now(),
        submittedBy: actor.actorId,
        approvedAt: null,
        approvedBy: null,
      });
    });
  }

  /** Sends a submitted period back so it can change. */
  reopen(actor: ActorContext, span: Span, version: number): Promise<void> {
    authorize(actor, P.timesheets.periods.approve);
    return this.records.run(async () => {
      const period = await this.lock(actor.tenantId, span);
      if (period.status !== 'submitted' || period.version !== version) {
        throw new ConflictError(
          'CONFLICT',
          'Only a submitted pay period can be reopened. Someone may have just changed it, so reload the page.',
        );
      }
      await this.records.remove(this.periods, actor, period.id);
    });
  }

  /** Approves and freezes what is owed. Nothing worked in it can change afterwards. */
  approve(actor: ActorContext, span: Span, version: number): Promise<Period> {
    authorize(actor, P.timesheets.periods.approve);
    return this.records.run(async () => {
      const period = await this.lock(actor.tenantId, span);
      if (period.status !== 'submitted' || period.version !== version) {
        throw new ConflictError(
          'CONFLICT',
          'Only a submitted pay period can be approved. Someone may have just changed it, so reload the page.',
        );
      }
      await this.assertNothingToReview(actor.tenantId, span);
      for (const row of await this.rows(actor.tenantId, span)) {
        for (const engagement of ['employee', 'contractor'] as const) {
          const payable =
            engagement === 'employee' ? row.employeePayableMinutes : row.contractorPayableMinutes;
          if (payable === 0 && row.engagement !== engagement) {
            continue;
          }
          await this.lines.store.insert(
            this.records.build<Line>(actor, {
              periodId: period.id,
              caregiverId: row.caregiverId,
              engagement,
              visits: row.visits,
              scheduledMinutes: row.scheduledMinutes,
              actualMinutes: row.actualMinutes,
              payableMinutes: payable,
              payRateCents: row.payRateCents,
              payCents: centsFor(payable, row.payRateCents),
            }),
          );
        }
      }
      return this.records.change(
        this.periods,
        actor,
        period.id,
        period.version,
        { status: 'approved', approvedAt: this.records.now(), approvedBy: actor.actorId },
        'approved',
      );
    });
  }

  /** True when a submitted or approved period covers the date: its visits are settled. */
  async isSettled(tenantId: string, date: string): Promise<boolean> {
    const found = await this.periods.store.list(tenantId, {
      between: { field: 'startsOn', to: date },
    });
    return found.some((period) => period.endsOn >= date);
  }

  private async rows(tenantId: string, span: Span): Promise<Row[]> {
    const worked = await this.reviews.worked(tenantId, span.startsOn, span.endsOn);
    const rates = await this.rates(tenantId);
    const rows = new Map<string, Row>();
    for (const visit of worked.filter(
      (item): item is WorkedVisit & { caregiverId: string } => item.caregiverId !== null,
    )) {
      const person = rates.filter((rate) => rate.caregiverId === visit.caregiverId);
      const engagement =
        person.find(
          (rate) =>
            rate.startsOn <= visit.date && (rate.endsOn === null || rate.endsOn >= visit.date),
        ) ?? null;
      const row = rows.get(visit.caregiverId) ?? {
        caregiverId: visit.caregiverId,
        name: person[0]?.name ?? '',
        engagement: null,
        visits: 0,
        scheduledMinutes: 0,
        actualMinutes: 0,
        needsReview: 0,
        pending: 0,
        employeePayableMinutes: 0,
        contractorPayableMinutes: 0,
        payRateCents: null,
        payCents: null,
      };
      const settled = visit.state === 'clean' || visit.state === 'reviewed';
      const minutes = settled ? (visit.actualMinutes ?? 0) : 0;
      // Who the visit was booked as decides which pay it counts towards.
      const as = visit.assignedAs ?? engagement?.type ?? 'employee';
      row.visits += 1;
      row.scheduledMinutes += visit.scheduledMinutes;
      row.actualMinutes += minutes;
      row.needsReview += visit.state === 'needsReview' ? 1 : 0;
      row.pending += visit.state === 'pending' ? 1 : 0;
      row[as === 'employee' ? 'employeePayableMinutes' : 'contractorPayableMinutes'] += minutes;
      row.engagement = engagement?.type ?? row.engagement;
      row.payRateCents = engagement?.payRateCents ?? row.payRateCents;
      rows.set(visit.caregiverId, row);
    }
    return [...rows.values()]
      .map((row) => ({
        ...row,
        payCents: centsFor(
          row.employeePayableMinutes + row.contractorPayableMinutes,
          row.payRateCents,
        ),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async frozen(tenantId: string, period: Period): Promise<Row[]> {
    const lines = await this.lines.store.list(tenantId, { where: { periodId: period.id } });
    const rates = await this.rates(tenantId);
    return lines
      .map((line) => ({
        caregiverId: line.caregiverId,
        name: rates.find((rate) => rate.caregiverId === line.caregiverId)?.name ?? '',
        engagement: line.engagement,
        visits: line.visits,
        scheduledMinutes: line.scheduledMinutes,
        actualMinutes: line.actualMinutes,
        needsReview: 0,
        pending: 0,
        employeePayableMinutes: line.engagement === 'employee' ? line.payableMinutes : 0,
        contractorPayableMinutes: line.engagement === 'contractor' ? line.payableMinutes : 0,
        payRateCents: line.payRateCents,
        payCents: line.payCents,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async assertNothingToReview(tenantId: string, span: Span): Promise<void> {
    const worked = await this.reviews.worked(tenantId, span.startsOn, span.endsOn);
    const open = worked.filter(
      (visit) => visit.state === 'needsReview' || visit.state === 'pending',
    );
    if (open.length > 0) {
      throw new ConflictError(
        'VISITS_TO_REVIEW',
        `${open.length === 1 ? 'One visit' : `${open.length} visits`} in this period ${open.length === 1 ? 'still needs' : 'still need'} a decision. Sort ${open.length === 1 ? 'it' : 'them'} out on the Visits page, then submit.`,
      );
    }
  }

  private async assertPeriod(tenantId: string, span: Span): Promise<void> {
    const { kind, anchor } = await this.settings(tenantId);
    const expected = periodOf(span.startsOn, kind, anchor);
    if (expected.startsOn !== span.startsOn || expected.endsOn !== span.endsOn) {
      throw new ValidationError(
        'These dates don’t match your pay periods. Check the pay period setting.',
      );
    }
  }

  private async find(tenantId: string, span: Span): Promise<Period | null> {
    const [found] = await this.periods.store.list(tenantId, {
      where: { startsOn: span.startsOn, endsOn: span.endsOn },
    });
    return found ?? null;
  }

  private async lock(tenantId: string, span: Span): Promise<Period> {
    const found = await this.find(tenantId, span);
    const period = found ? await this.periods.store.lock(tenantId, found.id) : null;
    if (!period) {
      throw new NotFoundError('Timesheet period', span.startsOn);
    }
    return period;
  }
}
