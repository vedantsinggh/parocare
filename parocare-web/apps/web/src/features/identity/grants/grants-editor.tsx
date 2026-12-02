'use client';

import { useSession } from '@parocare/auth';
import { listAgencyPermissions, Permission, useCan } from '@parocare/permissions';
import { Alert, Button, CheckboxField } from '@parocare/ui';
import { useState } from 'react';

import { useSaveGrants, type AccountDetail, type Role } from '../accounts/api/accounts';
import { moduleLabel, permissionLabel } from './labels';

const modules = new Map<string, string[]>();
for (const permission of listAgencyPermissions()) {
  const module = permission.slice(0, permission.indexOf('.'));
  modules.set(module, [...(modules.get(module) ?? []), permission]);
}

function toggle<T>(list: readonly T[], item: T, on: boolean): T[] {
  return on ? [...list, item] : list.filter((value) => value !== item);
}

/** Remount with a new key when the account version changes, to reset the choices. */
export function GrantsEditor({ account, roles }: { account: AccountDetail; roles: Role[] }) {
  const { permissions: mine } = useSession();
  const canUpdate = useCan(Permission.identity.grants.update);
  const save = useSaveGrants(account.id);
  const [selected, setSelected] = useState(account.roles);
  const [extras, setExtras] = useState(account.extraPermissions);

  const chosen = roles.filter((role) => selected.includes(role.key));
  const fromRoles = new Set(chosen.flatMap((role) => role.permissions));
  const caregiver = new Set(roles.find((role) => role.key === 'caregiver')?.permissions);
  // Mirrors the API rule, which has the final say.
  const mayGrant = (permission: string) => mine.includes(permission) || caregiver.has(permission);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ roles: selected, extraPermissions: extras, version: account.version });
      }}
    >
      {save.error ? <Alert>{save.error.message}</Alert> : null}
      <fieldset className="rounded-lg border bg-card p-4" disabled={!canUpdate}>
        <legend className="px-1 text-base font-semibold">Roles</legend>
        <div className="flex flex-wrap gap-6">
          {roles.map((role) => (
            <CheckboxField
              key={role.key}
              label={role.label}
              checked={selected.includes(role.key)}
              onChange={(event) => setSelected(toggle(selected, role.key, event.target.checked))}
            />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[...modules].map(([module, permissions]) => (
          <fieldset key={module} className="rounded-lg border bg-card p-4" disabled={!canUpdate}>
            <legend className="px-1 font-semibold">{moduleLabel(module)}</legend>
            {permissions.map((permission) => {
              const inherited = fromRoles.has(permission);
              const extra = extras.includes(permission);
              return (
                <CheckboxField
                  key={permission}
                  label={permissionLabel(permission)}
                  hint={inherited ? 'From role' : extra ? 'Additional' : undefined}
                  checked={inherited || extra}
                  disabled={inherited || (!extra && !mayGrant(permission))}
                  onChange={(event) => setExtras(toggle(extras, permission, event.target.checked))}
                />
              );
            })}
          </fieldset>
        ))}
      </div>
      {canUpdate ? (
        <div>
          <Button type="submit" loading={save.isPending} disabled={selected.length === 0}>
            Save permissions
          </Button>
        </div>
      ) : null}
    </form>
  );
}
