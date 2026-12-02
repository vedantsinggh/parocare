/** Questions one module asks about another's records. */
import type { EligibilityInput, EngagementPeriod } from '../eligibility/policy.js';

export type AffectedVisit = {
  visitId: string;
  date: string;
  startMinute: number;
  clientName: string;
};

/** Answered by scheduling. */
export interface FutureVisits {
  forClient(tenantId: string, clientId: string, fromDate: string): Promise<AffectedVisit[]>;
  forCaregiver(
    tenantId: string,
    caregiverId: string,
    fromDate: string,
    toDate: string,
  ): Promise<AffectedVisit[]>;
}

export type { EngagementPeriod } from '../eligibility/policy.js';

/** What scheduling needs to know about a caregiver. */
export type CaregiverFacts = Omit<
  EligibilityInput['caregiver'],
  'engagements' | 'scheduledWeeklyMinutes' | 'otherVisits'
> & {
  name: string;
  phone: string | null;
  userId: string | null;
  engagements: readonly EngagementPeriod[];
};

export interface CaregiverLookup {
  /** The ids among those given that name caregivers of this agency. */
  existingCaregivers(tenantId: string, ids: readonly string[]): Promise<string[]>;
  existingCredentialTypes(tenantId: string, ids: readonly string[]): Promise<string[]>;
  /** Every caregiver, or those given. */
  facts(tenantId: string, ids?: readonly string[]): Promise<CaregiverFacts[]>;
  credentialTypes(
    tenantId: string,
  ): Promise<Array<{ typeId: string; name: string; mandatory: boolean }>>;
  /** Holds the caregiver until the unit of work ends. False if there is none. */
  lock(tenantId: string, id: string): Promise<boolean>;
  findByUser(
    tenantId: string,
    userId: string,
  ): Promise<{ id: string; name: string; active: boolean } | null>;
}

export type ClientFacts = {
  id: string;
  name: string;
  active: boolean;
  statusLabel: string;
  requiredCredentialTypeIds: readonly string[];
  requiredSkills: readonly string[];
  excludedCaregiverIds: readonly string[];
};

export type LocationFacts = {
  id: string;
  clientId: string;
  label: string;
  address: string;
  city: string;
  accessNotes: string | null;
};

export interface ClientLookup {
  facts(tenantId: string, ids: readonly string[]): Promise<ClientFacts[]>;
  locations(tenantId: string, ids: readonly string[]): Promise<LocationFacts[]>;
  /** Holds the client until the unit of work ends. */
  lock(tenantId: string, id: string): Promise<boolean>;
}

/** The calendar date it is now where the agency works. */
export type AgencyToday = (tenantId: string) => Promise<string>;
