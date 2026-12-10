import { DrizzleRecordStore } from '../../database/drizzle-record-store.js';
import type { DatabaseContext } from '../../database/transaction.js';
import type { AgencyToday, CaregiverLookup, FutureVisits } from '../../shared/application/ports.js';
import type { Records } from '../../shared/application/records.js';
import type { Notifier, StaffDirectory } from '../../shared/notifications/ports.js';
import type { Filter, RecordMeta, RecordStore } from '../../shared/persistence/record-store.js';
import { CaregiverService, type InviteCaregiver } from './application/caregiver-service.js';
import type {
  Availability,
  Caregiver,
  Credential,
  CredentialType,
  Engagement,
  TimeOff,
} from './domain/caregiver.js';
import {
  availabilityTable,
  caregiversTable,
  credentialsTable,
  credentialTypesTable,
  engagementsTable,
  timeOffTable,
} from './infrastructure/tables.js';

async function existing<T extends RecordMeta>(
  store: RecordStore<T>,
  tenantId: string,
  ids: readonly string[],
): Promise<string[]> {
  const found = await store.list(tenantId, { where: { id: [...ids] } as unknown as Filter<T> });
  return found.map((item) => item.id);
}

function byCaregiver<T extends { caregiverId: string }>(items: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    groups.set(item.caregiverId, [...(groups.get(item.caregiverId) ?? []), item]);
  }
  return groups;
}

export function createCaregiversModule(deps: {
  database: DatabaseContext;
  records: Records;
  visits: FutureVisits;
  today: AgencyToday;
  /** Looked up when used, because identity is built after this module. */
  staff: () => StaffDirectory;
  invite: InviteCaregiver;
  notifier: Notifier;
}) {
  const { database } = deps;
  const stores = {
    caregivers: new DrizzleRecordStore<Caregiver>(database, caregiversTable, 'Caregiver'),
    engagements: new DrizzleRecordStore<Engagement>(database, engagementsTable, 'Engagement'),
    credentialTypes: new DrizzleRecordStore<CredentialType>(
      database,
      credentialTypesTable,
      'Credential type',
    ),
    credentials: new DrizzleRecordStore<Credential>(database, credentialsTable, 'Credential'),
    availability: new DrizzleRecordStore<Availability>(database, availabilityTable, 'Availability'),
    timeOff: new DrizzleRecordStore<TimeOff>(database, timeOffTable, 'Time off request'),
  };
  const lookup: CaregiverLookup = {
    existingCaregivers: (tenantId, ids) => existing(stores.caregivers, tenantId, ids),
    existingCredentialTypes: (tenantId, ids) => existing(stores.credentialTypes, tenantId, ids),
    async facts(tenantId, only) {
      const mine = only ? { where: { caregiverId: [...only] } } : {};
      const people = await stores.caregivers.list(tenantId, {
        ...(only ? { where: { id: [...only] } } : {}),
        orderBy: 'name',
      });
      const engagements = byCaregiver(await stores.engagements.list(tenantId, mine));
      const credentials = byCaregiver(await stores.credentials.list(tenantId, mine));
      const availability = byCaregiver(await stores.availability.list(tenantId, mine));
      const timeOff = byCaregiver(
        await stores.timeOff.list(tenantId, {
          where: { status: 'approved', ...(only ? { caregiverId: [...only] } : {}) },
        }),
      );
      return people.map((person) => {
        const hours = availability.get(person.id)?.[0];
        return {
          id: person.id,
          name: person.name,
          phone: person.phone,
          userId: person.userId,
          active: person.status === 'active',
          skills: person.skills,
          preferredWeeklyMinutes: person.preferredWeeklyMinutes,
          engagements: engagements.get(person.id) ?? [],
          credentials: (credentials.get(person.id) ?? []).map((item) => ({
            typeId: item.credentialTypeId,
            issuedOn: item.issuedOn,
            expiresOn: item.expiresOn,
          })),
          weekly: hours?.weekly ?? [],
          exceptions: hours?.exceptions ?? [],
          approvedTimeOff: timeOff.get(person.id) ?? [],
        };
      });
    },
    async credentialTypes(tenantId) {
      const types = await stores.credentialTypes.list(tenantId);
      return types.map(({ id, name, mandatory }) => ({ typeId: id, name, mandatory }));
    },
    lock: async (tenantId, id) => (await stores.caregivers.lock(tenantId, id)) !== null,
    async findByUser(tenantId, userId) {
      const [person] = await stores.caregivers.list(tenantId, { where: { userId } });
      return person
        ? { id: person.id, name: person.name, active: person.status === 'active' }
        : null;
    },
  };
  const payRates = async (tenantId: string) => {
    const people = await stores.caregivers.list(tenantId);
    const engagements = await stores.engagements.list(tenantId);
    return engagements.map((item) => ({
      caregiverId: item.caregiverId,
      name: people.find((person) => person.id === item.caregiverId)?.name ?? '',
      type: item.type,
      startsOn: item.startsOn,
      endsOn: item.endsOn,
      payRateCents: item.payRateCents,
    }));
  };
  return {
    payRates,
    caregivers: new CaregiverService(
      stores,
      deps.records,
      deps.visits,
      deps.today,
      deps.staff,
      deps.invite,
      deps.notifier,
    ),
    lookup,
  };
}

export type CaregiversModule = ReturnType<typeof createCaregiversModule>;
