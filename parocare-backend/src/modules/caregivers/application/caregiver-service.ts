import type {
  AffectedVisit,
  AgencyToday,
  FutureVisits,
} from '../../../shared/application/ports.js';
import {
  authorize,
  type Kind,
  type NewRecord,
  type Records,
} from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import {
  credentialStatus,
  type CredentialStatus,
} from '../../../shared/eligibility/credentials.js';
import { NotFoundError, ValidationError } from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { Notifier, StaffDirectory } from '../../../shared/notifications/ports.js';
import type { RecordMeta, RecordStore } from '../../../shared/persistence/record-store.js';
import {
  assertPeriod,
  assertRanges,
  periodsOverlap,
  type Availability,
  type Caregiver,
  type Credential,
  type CredentialType,
  type Engagement,
  type TimeOff,
} from '../domain/caregiver.js';

export type CaregiverStores = {
  caregivers: RecordStore<Caregiver>;
  engagements: RecordStore<Engagement>;
  credentialTypes: RecordStore<CredentialType>;
  credentials: RecordStore<Credential>;
  availability: RecordStore<Availability>;
  timeOff: RecordStore<TimeOff>;
};

export type CaregiverInput = Omit<NewRecord<Caregiver>, 'userId'>;
export type EngagementInput = Pick<Engagement, 'type' | 'startsOn' | 'endsOn' | 'payRateCents'>;
export type CredentialTypeInput = Pick<CredentialType, 'name' | 'mandatory'>;
export type CredentialInput = Omit<NewRecord<Credential>, 'caregiverId'>;
export type AvailabilityInput = Pick<Availability, 'weekly' | 'exceptions'>;
export type TimeOffInput = Pick<TimeOff, 'startsOn' | 'endsOn' | 'reason'>;

export type CredentialView = Credential & { typeName: string; status: CredentialStatus };
export type TimeOffView = TimeOff & { caregiverName: string };
export type CaregiverSummary = Caregiver & {
  engagement: Engagement['type'] | null;
  /** Null for those who may not read credentials. */
  credentials: { expired: number; expiring: number; missingMandatory: number } | null;
};

export type CaregiverListQuery = {
  page: number;
  pageSize: number;
  direction: 'asc' | 'desc';
  search?: string;
  status?: Caregiver['status'];
};

/** Creates a caregiver account and returns its id. Checks the actor may invite. */
export type InviteCaregiver = (
  actor: ActorContext,
  person: { email: string; name: string },
) => Promise<string>;

type Child = RecordMeta & { caregiverId: string };

function current(period: { startsOn: string; endsOn: string | null }, today: string): boolean {
  return period.startsOn <= today && (period.endsOn === null || period.endsOn >= today);
}

export class CaregiverService {
  private readonly caregiver: Kind<Caregiver>;
  private readonly engagement: Kind<Engagement>;
  private readonly credentialType: Kind<CredentialType>;
  private readonly credential: Kind<Credential>;
  private readonly availabilityKind: Kind<Availability>;
  private readonly timeOffKind: Kind<TimeOff>;

  constructor(
    stores: CaregiverStores,
    private readonly records: Records,
    private readonly visits: FutureVisits,
    private readonly today: AgencyToday,
    private readonly staff: () => StaffDirectory,
    private readonly invite: InviteCaregiver,
    private readonly notifier: Notifier,
  ) {
    const kind = <T extends RecordMeta>(
      store: RecordStore<T>,
      label: string,
      audit: string,
    ): Kind<T> => ({ store, label, audit: `caregivers.${audit}` });
    this.caregiver = kind(stores.caregivers, 'Caregiver', 'profile');
    this.engagement = kind(stores.engagements, 'Engagement', 'engagement');
    this.credentialType = kind(stores.credentialTypes, 'Credential type', 'credentialType');
    this.credential = kind(stores.credentials, 'Credential', 'credential');
    this.availabilityKind = kind(stores.availability, 'Availability', 'availability');
    this.timeOffKind = kind(stores.timeOff, 'Time off request', 'timeOff');
  }

  async list(
    actor: ActorContext,
    query: CaregiverListQuery,
  ): Promise<{ items: CaregiverSummary[]; totalItems: number }> {
    authorize(actor, P.caregivers.profiles.read);
    const { tenantId } = actor;
    const result = await this.caregiver.store.page(tenantId, {
      page: query.page,
      pageSize: query.pageSize,
      orderBy: 'name',
      direction: query.direction,
      ...(query.status ? { where: { status: query.status } } : {}),
      ...(query.search ? { search: { text: query.search, fields: ['name', 'email'] } } : {}),
    });
    const ids = result.items.map((item) => item.id);
    const today = await this.today(tenantId);
    const engagements = actor.permissions.includes(P.caregivers.engagements.read)
      ? await this.engagement.store.list(tenantId, { where: { caregiverId: ids } })
      : [];
    const mayReadCredentials = actor.permissions.includes(P.caregivers.credentials.read);
    const credentials = mayReadCredentials
      ? await this.credential.store.list(tenantId, { where: { caregiverId: ids } })
      : [];
    const mandatory = mayReadCredentials
      ? await this.credentialType.store.list(tenantId, { where: { mandatory: true } })
      : [];

    const summarize = (caregiverId: string) => {
      const held = credentials.filter((item) => item.caregiverId === caregiverId);
      // A renewed credential supersedes the older one of its type.
      const best = new Map<string, CredentialStatus>();
      const rank: Record<CredentialStatus, number> = {
        valid: 3,
        expiring: 2,
        notYetValid: 1,
        expired: 0,
      };
      for (const item of held) {
        const status = credentialStatus(item, today);
        const known = best.get(item.credentialTypeId);
        if (!known || rank[status] > rank[known]) {
          best.set(item.credentialTypeId, status);
        }
      }
      const statuses = [...best.values()];
      return {
        expired: statuses.filter((status) => status === 'expired').length,
        expiring: statuses.filter((status) => status === 'expiring').length,
        missingMandatory: mandatory.filter((type) => !best.has(type.id)).length,
      };
    };

    return {
      totalItems: result.totalItems,
      items: result.items.map((item) => ({
        ...item,
        engagement:
          engagements.find((one) => one.caregiverId === item.id && current(one, today))?.type ??
          null,
        credentials: mayReadCredentials ? summarize(item.id) : null,
      })),
    };
  }

  get(actor: ActorContext, id: string): Promise<Caregiver> {
    authorize(actor, P.caregivers.profiles.read);
    return this.records.require(this.caregiver, actor.tenantId, id);
  }

  create(actor: ActorContext, input: CaregiverInput): Promise<Caregiver> {
    authorize(actor, P.caregivers.profiles.create);
    return this.records.create(this.caregiver, actor, { ...input, userId: null });
  }

  update(actor: ActorContext, id: string, input: CaregiverInput & { version: number }) {
    authorize(actor, P.caregivers.profiles.update);
    const { version, ...patch } = input;
    return this.records.change(this.caregiver, actor, id, version, patch);
  }

  /** Links the account a caregiver signs in with, or unlinks it with null. */
  linkAccount(
    actor: ActorContext,
    id: string,
    input: { userId: string | null; version: number },
  ): Promise<Caregiver> {
    // It decides whose records an account opens, so it is an account change.
    authorize(actor, P.identity.accounts.update);
    authorize(actor, P.caregivers.profiles.update);
    return this.records.run(async () => {
      if (input.userId !== null) {
        const [account] = await this.staff().contacts(actor.tenantId, [input.userId]);
        if (!account) {
          throw new ValidationError('Unknown account');
        }
      }
      return this.records.change(
        this.caregiver,
        actor,
        id,
        input.version,
        { userId: input.userId },
        'accountLinked',
      );
    });
  }

  /** Invites the caregiver to sign in, using the email on their profile. */
  inviteToSignIn(actor: ActorContext, id: string): Promise<Caregiver> {
    authorize(actor, P.caregivers.profiles.update);
    return this.underCaregiver(actor, id, async () => {
      const caregiver = await this.records.require(this.caregiver, actor.tenantId, id);
      if (caregiver.userId) {
        throw new ValidationError('This caregiver already has a sign-in account');
      }
      if (!caregiver.email) {
        throw new ValidationError('Add an email address to the profile first');
      }
      const userId = await this.invite(actor, { email: caregiver.email, name: caregiver.name });
      return this.records.change(
        this.caregiver,
        actor,
        id,
        caregiver.version,
        { userId },
        'accountLinked',
      );
    });
  }

  async engagements(actor: ActorContext, caregiverId: string): Promise<Engagement[]> {
    authorize(actor, P.caregivers.engagements.read);
    await this.records.require(this.caregiver, actor.tenantId, caregiverId);
    const items = await this.engagement.store.list(actor.tenantId, {
      where: { caregiverId },
      orderBy: 'startsOn',
      direction: 'desc',
    });
    const mayPay = actor.permissions.includes(P.timesheets.payables.read);
    return items.map((item) => (mayPay ? item : { ...item, payRateCents: null }));
  }

  addEngagement(actor: ActorContext, caregiverId: string, input: EngagementInput) {
    authorize(actor, P.caregivers.engagements.update);
    this.assertMaySetPay(actor, input.payRateCents);
    return this.underCaregiver(actor, caregiverId, async () => {
      await this.assertNoOverlap(actor.tenantId, caregiverId, input);
      return this.records.create(this.engagement, actor, { ...input, caregiverId });
    });
  }

  updateEngagement(
    actor: ActorContext,
    caregiverId: string,
    id: string,
    input: EngagementInput & { version: number },
  ) {
    authorize(actor, P.caregivers.engagements.update);
    const { version, ...patch } = input;
    return this.underCaregiver(actor, caregiverId, async () => {
      const current = await this.records.require(this.engagement, actor.tenantId, id);
      // Someone who cannot see pay keeps the rate that is there.
      if (!actor.permissions.includes(P.timesheets.payables.read)) {
        patch.payRateCents = current.payRateCents;
      }
      await this.child(this.engagement, actor, caregiverId, id);
      await this.assertNoOverlap(actor.tenantId, caregiverId, patch, id);
      return this.records.change(this.engagement, actor, id, version, patch);
    });
  }

  credentialTypes(actor: ActorContext): Promise<CredentialType[]> {
    // Needed both to record credentials and to say which a client requires.
    if (!actor.permissions.includes(P.clients.requirements.read)) {
      authorize(actor, P.caregivers.credentials.read);
    }
    return this.credentialType.store.list(actor.tenantId, { orderBy: 'name' });
  }

  addCredentialType(actor: ActorContext, input: CredentialTypeInput) {
    authorize(actor, P.caregivers.credentials.create);
    return this.records.create(this.credentialType, actor, input);
  }

  updateCredentialType(
    actor: ActorContext,
    id: string,
    input: CredentialTypeInput & { version: number },
  ) {
    authorize(actor, P.caregivers.credentials.update);
    const { version, ...patch } = input;
    return this.records.change(this.credentialType, actor, id, version, patch);
  }

  async credentials(actor: ActorContext, caregiverId: string): Promise<CredentialView[]> {
    authorize(actor, P.caregivers.credentials.read);
    await this.records.require(this.caregiver, actor.tenantId, caregiverId);
    const items = await this.credential.store.list(actor.tenantId, {
      where: { caregiverId },
      orderBy: 'expiresOn',
      direction: 'desc',
    });
    return this.describe(actor.tenantId, items);
  }

  addCredential(actor: ActorContext, caregiverId: string, input: CredentialInput) {
    authorize(actor, P.caregivers.credentials.create);
    return this.underCaregiver(actor, caregiverId, async () => {
      await this.assertCredential(actor.tenantId, input);
      const created = await this.records.create(this.credential, actor, {
        ...input,
        caregiverId,
      });
      return this.describeOne(actor.tenantId, created);
    });
  }

  updateCredential(
    actor: ActorContext,
    caregiverId: string,
    id: string,
    input: CredentialInput & { version: number },
  ) {
    authorize(actor, P.caregivers.credentials.update);
    const { version, ...patch } = input;
    return this.underCaregiver(actor, caregiverId, async () => {
      await this.child(this.credential, actor, caregiverId, id);
      await this.assertCredential(actor.tenantId, patch);
      const next = await this.records.change(this.credential, actor, id, version, patch);
      return this.describeOne(actor.tenantId, next);
    });
  }

  async availability(actor: ActorContext, caregiverId: string): Promise<Availability | null> {
    authorize(actor, P.caregivers.availability.read);
    await this.records.require(this.caregiver, actor.tenantId, caregiverId);
    const [found] = await this.availabilityKind.store.list(actor.tenantId, {
      where: { caregiverId },
    });
    return found ?? null;
  }

  /** Version 0 means none has been saved yet. */
  saveAvailability(
    actor: ActorContext,
    caregiverId: string,
    input: AvailabilityInput & { version: number },
  ) {
    authorize(actor, P.caregivers.availability.update);
    const { version, ...values } = input;
    assertRanges([...values.weekly, ...values.exceptions]);
    return this.underCaregiver(actor, caregiverId, async () => {
      const [found] = await this.availabilityKind.store.list(actor.tenantId, {
        where: { caregiverId },
      });
      if (!found) {
        if (version !== 0) {
          throw new ValidationError('Availability has not been saved before');
        }
        return this.records.create(this.availabilityKind, actor, { ...values, caregiverId });
      }
      return this.records.change(this.availabilityKind, actor, found.id, version, values);
    });
  }

  async timeOff(
    actor: ActorContext,
    filter: { status?: TimeOff['status']; caregiverId?: string },
  ): Promise<TimeOffView[]> {
    authorize(actor, P.caregivers.timeOff.read);
    const items = await this.timeOffKind.store.list(actor.tenantId, {
      where: filter,
      orderBy: 'startsOn',
    });
    return this.withNames(actor.tenantId, items);
  }

  requestTimeOff(actor: ActorContext, caregiverId: string, input: TimeOffInput) {
    authorize(actor, P.caregivers.timeOff.create);
    assertPeriod(input);
    return this.underCaregiver(actor, caregiverId, async () => {
      const created = await this.records.create(this.timeOffKind, actor, {
        ...input,
        caregiverId,
        status: 'pending',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
      });
      const [view] = await this.withNames(actor.tenantId, [created]);
      return view as TimeOffView;
    });
  }

  /** A caregiver asking for their own time off. */
  async requestOwnTimeOff(actor: ActorContext, caregiverId: string, input: TimeOffInput) {
    authorize(actor, P.selfService.timeOff.create);
    assertPeriod(input);
    const request = await this.underCaregiver(actor, caregiverId, () =>
      this.records.create(this.timeOffKind, actor, {
        ...input,
        caregiverId,
        status: 'pending',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
      }),
    );
    const [view] = await this.withNames(actor.tenantId, [request]);
    return view as TimeOffView;
  }

  async ownTimeOff(actor: ActorContext, caregiverId: string): Promise<TimeOffView[]> {
    authorize(actor, P.selfService.timeOff.create);
    const items = await this.timeOffKind.store.list(actor.tenantId, {
      where: { caregiverId },
      orderBy: 'startsOn',
      direction: 'desc',
    });
    return this.withNames(actor.tenantId, items);
  }

  /** Visits that approving the request would leave uncovered. */
  async timeOffImpact(actor: ActorContext, id: string): Promise<AffectedVisit[]> {
    authorize(actor, P.caregivers.timeOff.read);
    const request = await this.records.require(this.timeOffKind, actor.tenantId, id);
    return this.visits.forCaregiver(
      actor.tenantId,
      request.caregiverId,
      request.startsOn,
      request.endsOn,
    );
  }

  decideTimeOff(
    actor: ActorContext,
    id: string,
    input: { decision: 'approved' | 'declined'; reason?: string | null | undefined; version: number },
  ): Promise<TimeOffView> {
    authorize(actor, P.caregivers.timeOff.approve);
    const trimmed = input.reason?.trim() ?? '';
    if (input.decision === 'declined' && !trimmed) {
      throw new ValidationError('Enter a reason for declining');
    }
    return this.records.run(async () => {
      const request = await this.records.require(this.timeOffKind, actor.tenantId, id);
      // Assignment takes the same lock, so the two cannot pass each other.
      const person = await this.caregiver.store.lock(actor.tenantId, request.caregiverId);
      if (request.status !== 'pending') {
        throw new ValidationError('This request has already been decided');
      }
      const decisionReason = input.decision === 'declined' ? trimmed : null;
      const next = await this.records.change(
        this.timeOffKind,
        actor,
        id,
        input.version,
        {
          status: input.decision,
          decidedBy: actor.actorId,
          decidedAt: this.records.now(),
          decisionReason,
        },
        input.decision,
      );
      if (person?.userId) {
        const span =
          request.startsOn === request.endsOn
            ? request.startsOn
            : `${request.startsOn} to ${request.endsOn}`;
        await this.notifier.notify({
          tenantId: actor.tenantId,
          userIds: [person.userId],
          category: 'schedule',
          title: input.decision === 'approved' ? 'Time off approved' : 'Time off declined',
          body:
            input.decision === 'declined'
              ? `Your time-off request for ${span} was declined: ${decisionReason}`
              : `Your time-off request for ${span} was approved.`,
          link: '/my/time-off',
          email: true,
        });
      }
      const [view] = await this.withNames(actor.tenantId, [next]);
      return view as TimeOffView;
    });
  }

  private async withNames(tenantId: string, items: TimeOff[]): Promise<TimeOffView[]> {
    const caregivers = await this.caregiver.store.list(tenantId, {
      where: { id: items.map((item) => item.caregiverId) },
    });
    const names = new Map(caregivers.map((item) => [item.id, item.name]));
    return items.map((item) => ({ ...item, caregiverName: names.get(item.caregiverId) ?? '' }));
  }

  private async describe(tenantId: string, items: Credential[]): Promise<CredentialView[]> {
    const types = await this.credentialType.store.list(tenantId);
    const names = new Map(types.map((type) => [type.id, type.name]));
    const today = await this.today(tenantId);
    return items.map((item) => ({
      ...item,
      typeName: names.get(item.credentialTypeId) ?? '',
      status: credentialStatus(item, today),
    }));
  }

  private async describeOne(tenantId: string, item: Credential): Promise<CredentialView> {
    const [view] = await this.describe(tenantId, [item]);
    return view as CredentialView;
  }

  private async assertCredential(tenantId: string, input: CredentialInput): Promise<void> {
    assertPeriod({ startsOn: input.issuedOn ?? '0000-01-01', endsOn: input.expiresOn });
    if (!(await this.credentialType.store.find(tenantId, input.credentialTypeId))) {
      throw new ValidationError('Unknown credential type');
    }
  }

  private assertMaySetPay(actor: ActorContext, payRateCents: number | null): void {
    if (payRateCents !== null) {
      authorize(actor, P.timesheets.payables.read);
    }
  }

  /** A caregiver is engaged one way at a time, though that can change over time. */
  private async assertNoOverlap(
    tenantId: string,
    caregiverId: string,
    input: EngagementInput,
    keep?: string,
  ): Promise<void> {
    assertPeriod(input);
    const others = await this.engagement.store.list(tenantId, { where: { caregiverId } });
    if (others.some((other) => other.id !== keep && periodsOverlap(other, input))) {
      throw new ValidationError(
        'This caregiver already has an engagement for some of these dates. To change the pay rate or dates, click Edit on that engagement instead.',
      );
    }
  }

  private underCaregiver<T>(actor: ActorContext, id: string, work: () => Promise<T>) {
    return this.records.run(async () => {
      if (!(await this.caregiver.store.lock(actor.tenantId, id))) {
        throw new NotFoundError('Caregiver', id);
      }
      return work();
    });
  }

  private async child<T extends Child>(
    kind: Kind<T>,
    actor: ActorContext,
    caregiverId: string,
    id: string,
  ): Promise<void> {
    const record = await this.records.require(kind, actor.tenantId, id);
    if (record.caregiverId !== caregiverId) {
      throw new NotFoundError(kind.label, id);
    }
  }
}
