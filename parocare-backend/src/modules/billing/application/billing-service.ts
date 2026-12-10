import type { ClientLookup } from '../../../shared/application/ports.js';
import {
  authorize,
  type Kind,
  type NewRecord,
  type Records,
} from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { addDays } from '../../../shared/eligibility/dates.js';
import { dayText } from '../../../shared/time/zoned.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import { centsFor, sumCents } from '../../../shared/money.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import type { ReviewService } from '../../verification/application/review-service.js';
import { billedMinutes, type Agreement, type Draft, type DraftLine } from '../domain/billing.js';

export type AgreementInput = Omit<NewRecord<Agreement>, 'clientId'>;

export type Excluded = { visitId: string; date: string; reason: string };

/** Number allocation needs the agency held still. */
export type LockAgency = (tenantId: string) => Promise<void>;

const LONGEST_DAYS = 92;

export class BillingService {
  constructor(
    private readonly agreements: Kind<Agreement>,
    private readonly drafts: Kind<Draft>,
    private readonly lines: Kind<DraftLine>,
    private readonly reviews: ReviewService,
    private readonly clients: ClientLookup,
    private readonly lockAgency: LockAgency,
    private readonly records: Records,
    private readonly clock: AgencyClock,
  ) {}

  async agreementList(actor: ActorContext, clientId?: string) {
    authorize(actor, P.billing.agreements.read);
    const items = await this.agreements.store.list(actor.tenantId, {
      ...(clientId ? { where: { clientId } } : {}),
      orderBy: 'startsOn',
      direction: 'desc',
    });
    return this.named(actor.tenantId, items);
  }

  addAgreement(actor: ActorContext, clientId: string, input: AgreementInput) {
    authorize(actor, P.billing.agreements.update);
    this.assertAgreement(input);
    return this.records.run(async () => {
      if (!(await this.clients.lock(actor.tenantId, clientId))) {
        throw new NotFoundError('Client', clientId);
      }
      const created = await this.records
        .create(this.agreements, actor, { ...input, clientId })
        .catch(this.overlap);
      return this.one(actor.tenantId, created);
    });
  }

  updateAgreement(actor: ActorContext, id: string, input: AgreementInput & { version: number }) {
    authorize(actor, P.billing.agreements.update);
    const { version, ...values } = input;
    this.assertAgreement(values);
    return this.records.run(async () => {
      const current = await this.records.require(this.agreements, actor.tenantId, id);
      await this.clients.lock(actor.tenantId, current.clientId);
      const changed = await this.records
        .change(this.agreements, actor, id, version, values)
        .catch(this.overlap);
      return this.one(actor.tenantId, changed);
    });
  }

  async draftList(actor: ActorContext) {
    authorize(actor, P.billing.drafts.read);
    const items = await this.drafts.store.list(actor.tenantId, {
      orderBy: 'number',
      direction: 'desc',
    });
    return this.named(actor.tenantId, items);
  }

  async draft(actor: ActorContext, id: string) {
    authorize(actor, P.billing.drafts.read);
    const draft = await this.records.require(this.drafts, actor.tenantId, id);
    const [view] = await this.named(actor.tenantId, [draft]);
    const lines = await this.lines.store.list(actor.tenantId, {
      where: { draftId: id },
      orderBy: 'date',
    });
    return { ...(view as Draft & { clientName: string }), lines };
  }

  /**
   * Drafts an invoice from settled visits under the agreement. Visits still under review, or
   * already on another draft, are left out and listed. Nothing is charged.
   */
  createDraft(actor: ActorContext, input: { clientId: string; startsOn: string; endsOn: string }) {
    authorize(actor, P.billing.drafts.create);
    const { clientId, startsOn, endsOn } = input;
    if (endsOn < startsOn) {
      throw new ValidationError('The “To” date is before the “From” date.');
    }
    if (addDays(startsOn, LONGEST_DAYS) < endsOn) {
      throw new ValidationError('That’s more than three months. Pick a shorter range.');
    }
    return this.records.run(async () => {
      const { date: today } = await this.clock.now(actor.tenantId);
      if (endsOn >= today) {
        throw new ValidationError(
          `Today isn’t over yet, so the “To” date has to be ${dayText(addDays(today, -1))} or earlier.`,
        );
      }
      if (!(await this.clients.lock(actor.tenantId, clientId))) {
        throw new NotFoundError('Client', clientId);
      }
      await this.lockAgency(actor.tenantId);
      const agreements = await this.agreements.store.list(actor.tenantId, { where: { clientId } });
      const worked = (await this.reviews.worked(actor.tenantId, startsOn, endsOn)).filter(
        (visit) => visit.clientId === clientId,
      );
      const billed = new Set(
        (
          await this.lines.store.list(actor.tenantId, {
            where: { visitId: worked.map((visit) => visit.visitId), live: true },
          })
        ).map((line) => line.visitId),
      );
      const excluded: Excluded[] = [];
      const lines: Array<Omit<NewRecord<DraftLine>, 'draftId' | 'live'>> = [];
      let tax: number | null | undefined;
      for (const visit of worked) {
        const agreement = agreements.find(
          (item) =>
            item.startsOn <= visit.date && (item.endsOn === null || item.endsOn >= visit.date),
        );
        const skip = (reason: string) =>
          excluded.push({ visitId: visit.visitId, date: visit.date, reason });
        if (billed.has(visit.visitId)) {
          skip('Already on another draft');
        } else if (!agreement) {
          skip('No billing agreement for this date');
        } else if (visit.state !== 'clean' && visit.state !== 'reviewed') {
          skip('Still needs a decision on the Visits page');
        } else {
          const minutes =
            agreement.basis === 'actual' ? (visit.actualMinutes ?? 0) : visit.scheduledMinutes;
          const charged = billedMinutes(agreement, minutes);
          if (charged === 0) {
            skip('Marked as not worked');
            continue;
          }
          lines.push({
            visitId: visit.visitId,
            date: visit.date,
            actualMinutes: visit.actualMinutes,
            billedMinutes: charged,
            rateCents: agreement.rateCents,
            amountCents: centsFor(charged, agreement.rateCents),
          });
          // One tax rate per draft; a range that spans a change of rate is refused below.
          tax =
            tax === undefined || tax === agreement.taxBasisPoints ? agreement.taxBasisPoints : NaN;
        }
      }
      if (lines.length === 0) {
        throw new ValidationError(
          excluded.length > 0
            ? `There’s nothing to bill for these dates. Visits left out: ${[...new Set(excluded.map((item) => item.reason.toLowerCase()))].join('; ')}.`
            : 'This client has no visits in these dates.',
        );
      }
      if (Number.isNaN(tax)) {
        throw new ValidationError(
          'The tax rate changes partway through these dates. Make a separate draft for each part.',
        );
      }
      const subtotal = sumCents(lines.map((line) => line.amountCents));
      const taxCents = subtotal === null ? null : Math.round((subtotal * (tax ?? 0)) / 10_000);
      const existing = await this.drafts.store.list(actor.tenantId, {
        orderBy: 'number',
        direction: 'desc',
      });
      const draft = await this.records.create(this.drafts, actor, {
        number: (existing[0]?.number ?? 0) + 1,
        clientId,
        startsOn,
        endsOn,
        status: 'draft',
        billableMinutes: lines.reduce((total, line) => total + line.billedMinutes, 0),
        subtotalCents: subtotal,
        taxCents,
        totalCents: subtotal === null || taxCents === null ? null : subtotal + taxCents,
        voidReason: null,
      });
      for (const line of lines) {
        await this.lines.store
          .insert(this.records.build<DraftLine>(actor, { ...line, draftId: draft.id, live: true }))
          .catch(() => {
            throw new ConflictError(
              'ALREADY_BILLED',
              'Someone else just put one of these visits on a draft. Try again.',
            );
          });
      }
      return { draft: await this.one(actor.tenantId, draft), excluded };
    });
  }

  markReady(actor: ActorContext, id: string, version: number) {
    authorize(actor, P.billing.drafts.update);
    return this.records.run(async () => {
      const draft = await this.records.require(this.drafts, actor.tenantId, id);
      if (draft.status !== 'draft') {
        throw new ValidationError('This draft is already marked ready or has been voided.');
      }
      return this.records.change(this.drafts, actor, id, version, { status: 'ready' }, 'ready');
    });
  }

  /** Withdraws a draft so its visits can be drafted again. It stays in the list. */
  voidDraft(actor: ActorContext, id: string, input: { reason: string; version: number }) {
    authorize(actor, P.billing.drafts.update);
    return this.records.run(async () => {
      const draft = await this.drafts.store.lock(actor.tenantId, id);
      if (!draft) {
        throw new NotFoundError('Draft', id);
      }
      if (draft.status === 'void') {
        throw new ValidationError('This draft has already been voided.');
      }
      const lines = await this.lines.store.list(actor.tenantId, { where: { draftId: id } });
      for (const line of lines) {
        // Lines are history, so the draft is voided by a fresh copy flagged not live.
        await this.lines.store.update(
          { ...line, live: false, version: line.version + 1 },
          line.version,
        );
      }
      return this.records.change(
        this.drafts,
        actor,
        id,
        input.version,
        { status: 'void', voidReason: input.reason.trim() },
        'voided',
      );
    });
  }

  private overlap = (error: unknown): never => {
    if (error instanceof ConflictError && error.code === 'DOUBLE_BOOKED') {
      throw new ConflictError(
        'AGREEMENTS_OVERLAP',
        'This client already has an agreement for some of these dates. Give that one an end date first, or change these dates.',
      );
    }
    throw error;
  };

  private assertAgreement(input: AgreementInput): void {
    if (input.endsOn !== null && input.endsOn < input.startsOn) {
      throw new ValidationError('The end date is before the start date.');
    }
  }

  private async one<T extends { clientId: string }>(tenantId: string, item: T) {
    const [view] = await this.named(tenantId, [item]);
    return view as T & { clientName: string };
  }

  private async named<T extends { clientId: string }>(tenantId: string, items: T[]) {
    const clients = await this.clients.facts(
      tenantId,
      items.map((item) => item.clientId),
    );
    return items.map((item) => ({
      ...item,
      clientName: clients.find((client) => client.id === item.clientId)?.name ?? '',
    }));
  }
}
