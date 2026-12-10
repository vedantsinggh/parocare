import type { CaregiverLookup, ClientLookup } from '../../../shared/application/ports.js';
import { authorize, type Kind, type Records } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { NotFoundError, ValidationError } from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { Notifier, StaffDirectory } from '../../../shared/notifications/ports.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import type { SchedulingService } from '../../scheduling/application/scheduling-service.js';
import type { Entry, Incident } from '../domain/incident.js';

export type IncidentInput = Pick<
  Incident,
  'summary' | 'description' | 'severity' | 'ownerId' | 'clientId' | 'caregiverId' | 'visitId'
>;

export class IncidentService {
  constructor(
    private readonly incidents: Kind<Incident>,
    private readonly entries: Kind<Entry>,
    private readonly clients: ClientLookup,
    private readonly caregivers: CaregiverLookup,
    private readonly scheduling: SchedulingService,
    private readonly staff: () => StaffDirectory,
    private readonly notifier: Notifier,
    private readonly lockAgency: (tenantId: string) => Promise<void>,
    private readonly records: Records,
    private readonly clock: AgencyClock,
  ) {}

  async list(
    actor: ActorContext,
    query: { status?: Incident['status']; page: number; pageSize: number },
  ) {
    authorize(actor, P.incidents.records.read);
    const result = await this.incidents.store.page(actor.tenantId, {
      ...query,
      ...(query.status ? { where: { status: query.status } } : {}),
      orderBy: 'number',
      direction: 'desc',
    });
    return { items: await this.views(actor.tenantId, result.items), totalItems: result.totalItems };
  }

  async get(actor: ActorContext, id: string) {
    authorize(actor, P.incidents.records.read);
    const incident = await this.records.require(this.incidents, actor.tenantId, id);
    const [view] = await this.views(actor.tenantId, [incident]);
    const entries = await this.entries.store.list(actor.tenantId, {
      where: { incidentId: id },
      orderBy: 'seq',
    });
    const people = await this.staff().contacts(
      actor.tenantId,
      entries.map((entry) => entry.createdBy),
    );
    return {
      ...(view as NonNullable<typeof view>),
      timeline: await Promise.all(
        entries.map(async (entry) => ({
          kind: entry.kind,
          body: entry.body,
          by: people.find((person) => person.id === entry.createdBy)?.name ?? '',
          at: await this.clock.text(actor.tenantId, entry.createdAt),
        })),
      ),
    };
  }

  create(actor: ActorContext, input: IncidentInput) {
    authorize(actor, P.incidents.records.create);
    return this.records.run(async () => {
      await this.assertLinks(actor.tenantId, input);
      await this.lockAgency(actor.tenantId);
      const [last] = await this.incidents.store.list(actor.tenantId, {
        orderBy: 'number',
        direction: 'desc',
      });
      const incident = await this.records.create(this.incidents, actor, {
        ...input,
        number: (last?.number ?? 0) + 1,
        status: 'open',
        resolution: null,
        resolvedAt: null,
        resolvedBy: null,
      });
      await this.add(actor, incident.id, 'created', `Recorded with ${input.severity} severity`);
      await this.tellOwner(actor, incident);
      return this.get(actor, incident.id);
    });
  }

  update(actor: ActorContext, id: string, input: IncidentInput & { version: number }) {
    authorize(actor, P.incidents.records.update);
    const { version, ...values } = input;
    return this.records.run(async () => {
      const before = await this.records.require(this.incidents, actor.tenantId, id);
      await this.assertLinks(actor.tenantId, values);
      const after = await this.records.change(this.incidents, actor, id, version, values);
      if (before.severity !== after.severity) {
        await this.add(
          actor,
          id,
          'severity',
          `Severity changed from ${before.severity} to ${after.severity}`,
        );
      }
      if (before.ownerId !== after.ownerId) {
        const [owner] = after.ownerId
          ? await this.staff().contacts(actor.tenantId, [after.ownerId])
          : [];
        await this.add(actor, id, 'owner', `Owner is now ${owner?.name ?? 'nobody'}`);
        await this.tellOwner(actor, after);
      }
      return this.get(actor, id);
    });
  }

  addEntry(actor: ActorContext, id: string, input: { kind: 'note' | 'action'; body: string }) {
    authorize(actor, P.incidents.records.update);
    return this.records.run(async () => {
      await this.records.require(this.incidents, actor.tenantId, id);
      await this.add(actor, id, input.kind, input.body.trim());
      return this.get(actor, id);
    });
  }

  resolve(actor: ActorContext, id: string, input: { resolution: string; version: number }) {
    authorize(actor, P.incidents.records.resolve);
    return this.records.run(async () => {
      const incident = await this.records.require(this.incidents, actor.tenantId, id);
      if (incident.status === 'resolved') {
        throw new ValidationError('This incident is already resolved.');
      }
      await this.records.change(
        this.incidents,
        actor,
        id,
        input.version,
        {
          status: 'resolved',
          resolution: input.resolution.trim(),
          resolvedAt: this.records.now(),
          resolvedBy: actor.actorId,
        },
        'resolved',
      );
      await this.add(actor, id, 'resolved', input.resolution.trim());
      return this.get(actor, id);
    });
  }

  reopen(actor: ActorContext, id: string, input: { reason: string; version: number }) {
    authorize(actor, P.incidents.records.resolve);
    return this.records.run(async () => {
      const incident = await this.records.require(this.incidents, actor.tenantId, id);
      if (incident.status !== 'resolved') {
        throw new ValidationError('This incident is still open, so there’s nothing to reopen.');
      }
      await this.records.change(
        this.incidents,
        actor,
        id,
        input.version,
        {
          status: 'open',
          resolution: null,
          resolvedAt: null,
          resolvedBy: null,
        },
        'reopened',
      );
      await this.add(actor, id, 'reopened', input.reason.trim());
      return this.get(actor, id);
    });
  }

  private add(actor: ActorContext, incidentId: string, kind: Entry['kind'], body: string) {
    return this.entries.store.insert(this.records.build<Entry>(actor, { incidentId, kind, body }));
  }

  private async tellOwner(actor: ActorContext, incident: Incident): Promise<void> {
    if (incident.ownerId && incident.ownerId !== actor.actorId) {
      await this.notifier.notify({
        tenantId: actor.tenantId,
        userIds: [incident.ownerId],
        category: 'staff',
        title: `Incident INC-${incident.number} is yours`,
        body: 'You are the owner of an incident. Open it in Parocare for the details.',
        link: `/incidents/${incident.id}`,
        email: true,
      });
    }
  }

  /** Every link must be to this agency's own records, and the owner an active office account. */
  private async assertLinks(tenantId: string, input: IncidentInput): Promise<void> {
    if (input.clientId && (await this.clients.facts(tenantId, [input.clientId])).length === 0) {
      throw new ValidationError('That client isn’t in your agency.');
    }
    if (
      input.caregiverId &&
      (await this.caregivers.existingCaregivers(tenantId, [input.caregiverId])).length === 0
    ) {
      throw new ValidationError('That caregiver isn’t in your agency.');
    }
    if (input.visitId) {
      const visit = await this.scheduling.find(tenantId, input.visitId);
      if (!visit) {
        throw new NotFoundError('Visit', input.visitId);
      }
      if (input.clientId && visit.clientId !== input.clientId) {
        throw new ValidationError('That visit belongs to a different client.');
      }
    }
    if (input.ownerId) {
      const holders = await this.staff().holders(tenantId, P.incidents.records.update);
      if (!holders.includes(input.ownerId)) {
        throw new ValidationError(
          'The owner has to be an active staff member who handles incidents.',
        );
      }
    }
  }

  private async views(tenantId: string, items: Incident[]) {
    const clients = await this.clients.facts(
      tenantId,
      items.map((item) => item.clientId).filter((id) => id !== null),
    );
    const people = await this.caregivers.facts(
      tenantId,
      items.map((item) => item.caregiverId).filter((id) => id !== null),
    );
    const owners = await this.staff().contacts(
      tenantId,
      items.map((item) => item.ownerId).filter((id) => id !== null),
    );
    return Promise.all(
      items.map(async (item) => ({
        ...item,
        clientName: clients.find((client) => client.id === item.clientId)?.name ?? null,
        caregiverName: people.find((person) => person.id === item.caregiverId)?.name ?? null,
        ownerName: owners.find((owner) => owner.id === item.ownerId)?.name ?? null,
        reportedAt: await this.clock.text(tenantId, item.createdAt),
      })),
    );
  }
}
