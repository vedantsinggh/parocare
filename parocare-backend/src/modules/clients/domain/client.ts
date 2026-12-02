import { ValidationError } from '../../../shared/errors/domain-error.js';
import type { RecordMeta } from '../../../shared/persistence/record-store.js';

export const CLIENT_STATUSES = [
  'inquiry',
  'active',
  'on_hold',
  'hospitalized',
  'discharged',
] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export type Client = RecordMeta & {
  name: string;
  preferredName: string | null;
  dateOfBirth: string | null;
  serviceNotes: string | null;
  status: ClientStatus;
};

export type Contact = RecordMeta & {
  clientId: string;
  name: string;
  relationship: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  /** Whether this person may decide things for the client. */
  canAuthorize: boolean;
  authorityNote: string | null;
};

export type Location = RecordMeta & {
  clientId: string;
  label: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  province: string;
  postalCode: string;
  accessNotes: string | null;
  isPrimary: boolean;
};

export type Requirements = RecordMeta & {
  clientId: string;
  serviceType: string | null;
  careNotes: string | null;
  requiredCredentialTypeIds: string[];
  requiredSkills: string[];
  excludedCaregiverIds: string[];
};

export type StatusChange = RecordMeta & {
  clientId: string;
  fromStatus: ClientStatus | null;
  toStatus: ClientStatus;
  reason: string;
};

export function assertStatusChange(from: ClientStatus, to: ClientStatus, reason: string): void {
  if (from === to) {
    throw new ValidationError('The client already has this status');
  }
  if (!reason.trim()) {
    throw new ValidationError('A reason is required');
  }
}
