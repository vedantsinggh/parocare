import type { Account, AccountStatus } from '../domain/account.js';
import type { RoleKey } from '../domain/roles.js';

export type AccountView = {
  id: string;
  email: string;
  name: string;
  status: AccountStatus;
  roles: RoleKey[];
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type AccountDetailView = AccountView & {
  extraPermissions: string[];
  effectivePermissions: string[];
};

export function toAccountView(account: Account): AccountView {
  const state = account.snapshot();
  return {
    id: state.id,
    email: state.email,
    name: state.name,
    status: state.status,
    roles: [...state.roles],
    version: state.version,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

export function toAccountDetailView(account: Account): AccountDetailView {
  return {
    ...toAccountView(account),
    extraPermissions: [...account.snapshot().extraPermissions],
    effectivePermissions: account.permissions(),
  };
}
