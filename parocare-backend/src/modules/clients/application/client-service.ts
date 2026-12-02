import {
  authorize,
  type Kind,
  type NewRecord,
  type Records,
} from '../../../shared/application/records.js';
import type {
  AgencyToday,
  AffectedVisit,
  CaregiverLookup,
  FutureVisits,
} from '../../../shared/application/ports.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { NotFoundError, ValidationError } from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { RecordMeta, RecordStore } from '../../../shared/persistence/record-store.js';
import {
  assertStatusChange,
  type Client,
  type ClientStatus,
  type Contact,
  type Location,
  type Requirements,
  type StatusChange,
} from '../domain/client.js';

export type ClientStores = {
  clients: RecordStore<Client>;
  contacts: RecordStore<Contact>;
  locations: RecordStore<Location>;
  requirements: RecordStore<Requirements>;
  history: RecordStore<StatusChange>;
};

export type ClientInput = Pick<Client, 'name' | 'preferredName' | 'dateOfBirth' | 'serviceNotes'>;
export type ContactInput = Omit<NewRecord<Contact>, 'clientId'>;
export type LocationInput = Omit<NewRecord<Location>, 'clientId'>;
export type RequirementsInput = Omit<NewRecord<Requirements>, 'clientId'>;

export type ClientSummary = Client & {
  primaryContact: string | null;
  locationCount: number;
};

export type ClientListQuery = {
  page: number;
  pageSize: number;
  direction: 'asc' | 'desc';
  search?: string;
  status?: ClientStatus;
};

type Child = RecordMeta & { clientId: string; isPrimary: boolean };

export class ClientService {
  private readonly client: Kind<Client>;
  private readonly contact: Kind<Contact>;
  private readonly location: Kind<Location>;
  private readonly requirement: Kind<Requirements>;
  private readonly statusChange: Kind<StatusChange>;

  constructor(
    stores: ClientStores,
    private readonly records: Records,
    private readonly caregivers: CaregiverLookup,
    private readonly visits: FutureVisits,
    private readonly today: AgencyToday,
  ) {
    this.client = { store: stores.clients, label: 'Client', audit: 'clients.record' };
    this.contact = { store: stores.contacts, label: 'Contact', audit: 'clients.contact' };
    this.location = { store: stores.locations, label: 'Location', audit: 'clients.location' };
    this.requirement = {
      store: stores.requirements,
      label: 'Requirements',
      audit: 'clients.requirements',
    };
    this.statusChange = {
      store: stores.history,
      label: 'Status change',
      audit: 'clients.statusHistory',
    };
  }

  async list(
    actor: ActorContext,
    query: ClientListQuery,
  ): Promise<{ items: ClientSummary[]; totalItems: number }> {
    authorize(actor, P.clients.records.read);
    const result = await this.client.store.page(actor.tenantId, {
      page: query.page,
      pageSize: query.pageSize,
      orderBy: 'name',
      direction: query.direction,
      ...(query.status ? { where: { status: query.status } } : {}),
      ...(query.search
        ? { search: { text: query.search, fields: ['name', 'preferredName'] } }
        : {}),
    });
    const ids = result.items.map((item) => item.id);
    // Contacts and locations appear only for those allowed to read them.
    const contacts = actor.permissions.includes(P.clients.contacts.read)
      ? await this.contact.store.list(actor.tenantId, {
          where: { clientId: ids, isPrimary: true },
        })
      : [];
    const locations = await this.location.store.list(actor.tenantId, {
      where: { clientId: ids },
    });
    return {
      totalItems: result.totalItems,
      items: result.items.map((item) => ({
        ...item,
        primaryContact: contacts.find((contact) => contact.clientId === item.id)?.name ?? null,
        locationCount: locations.filter((location) => location.clientId === item.id).length,
      })),
    };
  }

  get(actor: ActorContext, id: string): Promise<Client> {
    authorize(actor, P.clients.records.read);
    return this.records.require(this.client, actor.tenantId, id);
  }

  create(
    actor: ActorContext,
    input: ClientInput & { status: 'inquiry' | 'active' },
  ): Promise<Client> {
    authorize(actor, P.clients.records.create);
    return this.records.run(async () => {
      const client = await this.records.create(this.client, actor, input);
      await this.records.create(this.statusChange, actor, {
        clientId: client.id,
        fromStatus: null,
        toStatus: client.status,
        reason: 'Record created',
      });
      return client;
    });
  }

  update(actor: ActorContext, id: string, input: ClientInput & { version: number }) {
    authorize(actor, P.clients.records.update);
    const { version, ...patch } = input;
    return this.records.change(this.client, actor, id, version, patch);
  }

  /** What a status change would touch. Past visits are never part of it. */
  async statusImpact(actor: ActorContext, id: string): Promise<AffectedVisit[]> {
    authorize(actor, P.clients.records.changeStatus);
    await this.records.require(this.client, actor.tenantId, id);
    return this.visits.forClient(actor.tenantId, id, await this.today(actor.tenantId));
  }

  changeStatus(
    actor: ActorContext,
    id: string,
    input: { status: ClientStatus; reason: string; version: number },
  ): Promise<Client> {
    authorize(actor, P.clients.records.changeStatus);
    return this.underClient(actor, id, async () => {
      const current = await this.records.require(this.client, actor.tenantId, id);
      assertStatusChange(current.status, input.status, input.reason);
      const next = await this.records.change(
        this.client,
        actor,
        id,
        input.version,
        { status: input.status },
        'statusChanged',
      );
      await this.records.create(this.statusChange, actor, {
        clientId: id,
        fromStatus: current.status,
        toStatus: input.status,
        reason: input.reason.trim(),
      });
      return next;
    });
  }

  async statusHistory(actor: ActorContext, id: string): Promise<StatusChange[]> {
    authorize(actor, P.clients.records.read);
    await this.records.require(this.client, actor.tenantId, id);
    return this.statusChange.store.list(actor.tenantId, {
      where: { clientId: id },
      direction: 'desc',
    });
  }

  async contacts(actor: ActorContext, clientId: string): Promise<Contact[]> {
    authorize(actor, P.clients.contacts.read);
    await this.records.require(this.client, actor.tenantId, clientId);
    return this.contact.store.list(actor.tenantId, { where: { clientId } });
  }

  addContact(actor: ActorContext, clientId: string, input: ContactInput): Promise<Contact> {
    authorize(actor, P.clients.contacts.create);
    return this.underClient(actor, clientId, async () => {
      await this.demoteOthers(this.contact, actor, clientId, input.isPrimary);
      return this.records.create(this.contact, actor, { ...input, clientId });
    });
  }

  updateContact(
    actor: ActorContext,
    clientId: string,
    id: string,
    input: ContactInput & { version: number },
  ): Promise<Contact> {
    authorize(actor, P.clients.contacts.update);
    const { version, ...patch } = input;
    return this.underClient(actor, clientId, async () => {
      await this.child(this.contact, actor, clientId, id);
      await this.demoteOthers(this.contact, actor, clientId, patch.isPrimary, id);
      return this.records.change(this.contact, actor, id, version, patch);
    });
  }

  removeContact(actor: ActorContext, clientId: string, id: string): Promise<void> {
    authorize(actor, P.clients.contacts.delete);
    return this.underClient(actor, clientId, async () => {
      await this.child(this.contact, actor, clientId, id);
      await this.records.remove(this.contact, actor, id);
    });
  }

  async locations(actor: ActorContext, clientId: string): Promise<Location[]> {
    authorize(actor, P.clients.locations.read);
    await this.records.require(this.client, actor.tenantId, clientId);
    return this.location.store.list(actor.tenantId, { where: { clientId } });
  }

  addLocation(actor: ActorContext, clientId: string, input: LocationInput): Promise<Location> {
    authorize(actor, P.clients.locations.create);
    return this.underClient(actor, clientId, async () => {
      await this.demoteOthers(this.location, actor, clientId, input.isPrimary);
      return this.records.create(this.location, actor, { ...input, clientId });
    });
  }

  updateLocation(
    actor: ActorContext,
    clientId: string,
    id: string,
    input: LocationInput & { version: number },
  ): Promise<Location> {
    authorize(actor, P.clients.locations.update);
    const { version, ...patch } = input;
    return this.underClient(actor, clientId, async () => {
      await this.child(this.location, actor, clientId, id);
      await this.demoteOthers(this.location, actor, clientId, patch.isPrimary, id);
      return this.records.change(this.location, actor, id, version, patch);
    });
  }

  async requirements(actor: ActorContext, clientId: string): Promise<Requirements | null> {
    authorize(actor, P.clients.requirements.read);
    await this.records.require(this.client, actor.tenantId, clientId);
    const [found] = await this.requirement.store.list(actor.tenantId, { where: { clientId } });
    return found ?? null;
  }

  /** Version 0 means none has been saved yet. */
  saveRequirements(
    actor: ActorContext,
    clientId: string,
    input: RequirementsInput & { version: number },
  ): Promise<Requirements> {
    authorize(actor, P.clients.requirements.update);
    const { version, ...values } = input;
    return this.underClient(actor, clientId, async () => {
      await this.assertKnown(actor.tenantId, values);
      const [current] = await this.requirement.store.list(actor.tenantId, { where: { clientId } });
      if (!current) {
        if (version !== 0) {
          throw new ValidationError('Requirements have not been saved before');
        }
        return this.records.create(this.requirement, actor, { ...values, clientId });
      }
      return this.records.change(this.requirement, actor, current.id, version, values);
    });
  }

  private async assertKnown(tenantId: string, values: RequirementsInput): Promise<void> {
    const types = await this.caregivers.existingCredentialTypes(
      tenantId,
      values.requiredCredentialTypeIds,
    );
    if (types.length !== new Set(values.requiredCredentialTypeIds).size) {
      throw new ValidationError('Unknown credential type');
    }
    const excluded = await this.caregivers.existingCaregivers(
      tenantId,
      values.excludedCaregiverIds,
    );
    if (excluded.length !== new Set(values.excludedCaregiverIds).size) {
      throw new ValidationError('Unknown caregiver');
    }
  }

  /** Locks the client, so changes to its contacts and locations happen one at a time. */
  private underClient<T>(actor: ActorContext, clientId: string, work: () => Promise<T>) {
    return this.records.run(async () => {
      if (!(await this.client.store.lock(actor.tenantId, clientId))) {
        throw new NotFoundError('Client', clientId);
      }
      return work();
    });
  }

  private async child<T extends Child>(
    kind: Kind<T>,
    actor: ActorContext,
    clientId: string,
    id: string,
  ): Promise<T> {
    const record = await this.records.require(kind, actor.tenantId, id);
    if (record.clientId !== clientId) {
      throw new NotFoundError(kind.label, id);
    }
    return record;
  }

  /** Only one contact, and one location, is primary. */
  private async demoteOthers<T extends Child>(
    kind: Kind<T>,
    actor: ActorContext,
    clientId: string,
    isPrimary: boolean,
    keep?: string,
  ): Promise<void> {
    if (!isPrimary) {
      return;
    }
    const others = await kind.store.list(actor.tenantId, {
      where: { clientId, isPrimary: true } as Partial<T>,
    });
    for (const other of others.filter((item) => item.id !== keep)) {
      await this.records.change(kind, actor, other.id, other.version, {
        isPrimary: false,
      } as Partial<NewRecord<T>>);
    }
  }
}
