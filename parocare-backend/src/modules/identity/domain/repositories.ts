import type { Account, AccountStatus } from './account.js';

export type Agency = {
  id: string;
  name: string;
  status: 'active' | 'suspended';
};

export const ACCOUNT_SORT_FIELDS = ['created_at', 'name', 'email'] as const;
export type AccountSortField = (typeof ACCOUNT_SORT_FIELDS)[number];

export type AccountListQuery = {
  page: number;
  pageSize: number;
  sort: AccountSortField;
  direction: 'asc' | 'desc';
  search?: string;
  status?: AccountStatus;
};

export interface AccountRepository {
  insert(account: Account): Promise<void>;
  /** False when the stored version is not `expectedVersion`. */
  update(account: Account, expectedVersion: number): Promise<boolean>;
  findById(tenantId: string, id: string): Promise<Account | null>;
  /** Across all agencies. Only for authentication, where the tenant is not yet known. */
  findForAuthentication(by: { id: string } | { email: string }): Promise<Account | null>;
  list(
    tenantId: string,
    query: AccountListQuery,
  ): Promise<{ items: Account[]; totalItems: number }>;
  countActiveOwners(tenantId: string): Promise<number>;
  findMany(tenantId: string, ids: readonly string[]): Promise<Account[]>;
  listActive(tenantId: string): Promise<Account[]>;
}

export interface AgencyRepository {
  insert(agency: Agency, at: Date): Promise<void>;
  findById(id: string): Promise<Agency | null>;
  /** Serializes changes to one agency's staff until the unit of work ends. */
  lock(id: string): Promise<void>;
}

export type TokenPurpose = 'invite' | 'password_reset';

export type OneTimeToken = {
  id: string;
  tenantId: string;
  userId: string;
  purpose: TokenPurpose;
  expiresAt: Date;
  usedAt: Date | null;
};

export interface OneTimeTokenRepository {
  /** Replaces any unused token the user holds for the same purpose. */
  issue(token: OneTimeToken & { tokenHash: string; createdAt: Date }): Promise<void>;
  /** Locks the row until the unit of work ends, so a token is used once. */
  findForUpdate(tokenHash: string): Promise<OneTimeToken | null>;
  markUsed(id: string, at: Date): Promise<void>;
}

export type Session = {
  id: string;
  subjectId: string;
  audience: 'agency' | 'platform';
  /** Shared by every token descended from one sign-in. */
  familyId: string;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
};

export interface SessionRepository {
  insert(session: Session & { tokenHash: string; createdAt: Date }): Promise<void>;
  findForUpdate(tokenHash: string): Promise<Session | null>;
  markRotated(id: string, at: Date): Promise<void>;
  revokeFamily(familyId: string, at: Date): Promise<void>;
  revokeAll(subjectId: string, at: Date): Promise<void>;
}

export type Operator = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  isActive: boolean;
};

export interface OperatorRepository {
  insert(operator: Operator, at: Date): Promise<void>;
  findForAuthentication(by: { id: string } | { email: string }): Promise<Operator | null>;
}
