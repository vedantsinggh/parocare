import { AGENCY_PERMISSIONS } from '../../../shared/auth/permissions.js';
import { ValidationError } from '../../../shared/errors/domain-error.js';
import { effectivePermissions, ROLE_KEYS, type RoleKey } from './roles.js';

export const ACCOUNT_STATUSES = ['invited', 'active', 'deactivated'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export type Grants = {
  roles: readonly RoleKey[];
  extraPermissions: readonly string[];
};

export type AccountState = Grants & {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  passwordHash: string | null;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
  deletedAt: Date | null;
  deletedBy: string | null;
  version: number;
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function requireName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new ValidationError('Name is required');
  }
  return trimmed;
}

function validGrants(grants: Grants): Grants {
  const roles = [...new Set(grants.roles)];
  if (roles.length === 0 || roles.some((role) => !ROLE_KEYS.includes(role))) {
    throw new ValidationError('At least one known role is required');
  }
  const extras = [...new Set(grants.extraPermissions)].sort();
  if (extras.some((permission) => !AGENCY_PERMISSIONS.includes(permission))) {
    throw new ValidationError('Unknown permission');
  }
  return { roles, extraPermissions: extras };
}

export class Account {
  private constructor(private readonly state: AccountState) {}

  static invite(
    input: Grants & {
      id: string;
      tenantId: string;
      email: string;
      name: string;
      actorId: string;
      now: Date;
    },
  ): Account {
    const email = normalizeEmail(input.email);
    if (!email.includes('@')) {
      throw new ValidationError('Email is invalid');
    }
    return new Account({
      id: input.id,
      tenantId: input.tenantId,
      email,
      name: requireName(input.name),
      ...validGrants(input),
      passwordHash: null,
      status: 'invited',
      createdAt: input.now,
      updatedAt: input.now,
      createdBy: input.actorId,
      updatedBy: input.actorId,
      deletedAt: null,
      deletedBy: null,
      version: 1,
    });
  }

  static restore(state: AccountState): Account {
    return new Account({ ...state });
  }

  get isActive(): boolean {
    return this.state.status === 'active';
  }

  get isOwner(): boolean {
    return this.state.roles.includes('owner');
  }

  permissions(): string[] {
    return effectivePermissions(this.state.roles, this.state.extraPermissions);
  }

  activate(name: string, passwordHash: string, now: Date): void {
    if (this.state.status !== 'invited') {
      throw new ValidationError('This invitation is no longer valid');
    }
    this.state.name = requireName(name);
    this.state.passwordHash = passwordHash;
    this.state.status = 'active';
    this.touch(this.state.id, now);
  }

  changePassword(passwordHash: string, now: Date): void {
    this.state.passwordHash = passwordHash;
    this.touch(this.state.id, now);
  }

  rename(name: string, actorId: string, now: Date): void {
    this.state.name = requireName(name);
    this.touch(actorId, now);
  }

  setGrants(grants: Grants, actorId: string, now: Date): void {
    Object.assign(this.state, validGrants(grants));
    this.touch(actorId, now);
  }

  deactivate(actorId: string, now: Date): void {
    if (this.state.status === 'deactivated') {
      throw new ValidationError('The account is already deactivated');
    }
    this.state.status = 'deactivated';
    this.touch(actorId, now);
  }

  /** Back to active, or to invited if the person never set a password. */
  reactivate(actorId: string, now: Date): void {
    if (this.state.status !== 'deactivated') {
      throw new ValidationError('The account is not deactivated');
    }
    this.state.status = this.state.passwordHash ? 'active' : 'invited';
    this.touch(actorId, now);
  }

  snapshot(): AccountState {
    return { ...this.state };
  }

  private touch(actorId: string, now: Date): void {
    this.state.updatedAt = now;
    this.state.updatedBy = actorId;
    this.state.version += 1;
  }
}
