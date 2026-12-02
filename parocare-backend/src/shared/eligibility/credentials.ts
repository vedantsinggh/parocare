import { addDays } from './dates.js';

/** How far ahead a credential is reported as expiring. */
export const EXPIRING_WITHIN_DAYS = 30;

export type CredentialDates = {
  issuedOn: string | null;
  /** The last valid day. Null means it does not expire. */
  expiresOn: string | null;
};

export const CREDENTIAL_STATUSES = ['valid', 'expiring', 'expired', 'notYetValid'] as const;
export type CredentialStatus = (typeof CREDENTIAL_STATUSES)[number];

export function coversDate(credential: CredentialDates, date: string): boolean {
  return (
    (credential.issuedOn === null || credential.issuedOn <= date) &&
    (credential.expiresOn === null || credential.expiresOn >= date)
  );
}

export function credentialStatus(credential: CredentialDates, today: string): CredentialStatus {
  if (credential.expiresOn !== null && credential.expiresOn < today) {
    return 'expired';
  }
  if (credential.issuedOn !== null && credential.issuedOn > today) {
    return 'notYetValid';
  }
  const soon = addDays(today, EXPIRING_WITHIN_DAYS);
  return credential.expiresOn !== null && credential.expiresOn <= soon ? 'expiring' : 'valid';
}
