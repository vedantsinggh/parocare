'use client';

import { ApiError } from '@parocare/api';
import { useSession } from '@parocare/auth';
import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  Dialog,
  ErrorState,
  LoadingState,
  NoAccessState,
  PageHeader,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { GrantsEditor } from '../../grants/grants-editor';
import { useAccount, useAccountAction, useRoles, type AccountDetail } from '../api/accounts';
import { AccountStatus, roleLabel } from './account-status';

function Actions({ account }: { account: AccountDetail }) {
  const { user } = useSession();
  const action = useAccountAction(account.id);
  const [confirming, setConfirming] = useState(false);
  const run = (name: 'deactivate' | 'reactivate' | 'invitation', done: string) =>
    action.mutate(
      { action: name, version: account.version },
      {
        onSuccess: () => {
          toast.success(done);
          setConfirming(false);
        },
      },
    );

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {account.status === 'invited' ? (
          <Can need={Permission.identity.accounts.invite}>
            <Button
              variant="outline"
              loading={action.isPending}
              onClick={() => run('invitation', 'Invitation sent again')}
            >
              Send invitation again
            </Button>
          </Can>
        ) : null}
        <Can need={Permission.identity.accounts.deactivate}>
          {account.status === 'deactivated' ? (
            <Button
              loading={action.isPending}
              onClick={() => run('reactivate', 'Account reactivated')}
            >
              Reactivate
            </Button>
          ) : account.id === user?.id ? null : (
            <Dialog
              title={`Deactivate ${account.name}?`}
              description="They are signed out at once and cannot sign in until reactivated."
              open={confirming}
              onOpenChange={setConfirming}
              trigger={<Button variant="destructive">Deactivate</Button>}
            >
              {action.error ? <Alert>{action.error.message}</Alert> : null}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  loading={action.isPending}
                  onClick={() => run('deactivate', 'Account deactivated')}
                >
                  Deactivate account
                </Button>
              </div>
            </Dialog>
          )}
        </Can>
      </div>
      {action.error && !confirming ? <Alert>{action.error.message}</Alert> : null}
    </div>
  );
}

function Detail({ id }: { id: string }) {
  const account = useAccount(id);
  const roles = useRoles();
  const canReadGrants = useCan(Permission.identity.grants.read);
  const error = account.error ?? roles.error;

  if (error) {
    return error instanceof ApiError && error.status === 403 ? (
      <NoAccessState />
    ) : (
      <ErrorState message={error.message} onRetry={() => void account.refetch()} />
    );
  }
  if (!account.data || !roles.data) {
    return <LoadingState />;
  }
  return (
    <>
      <PageHeader
        title={account.data.name}
        description={`${account.data.email} · ${account.data.roles.map(roleLabel).join(', ')}`}
        action={<Actions account={account.data} />}
      />
      <div>
        <AccountStatus status={account.data.status} />
      </div>
      {canReadGrants ? (
        <GrantsEditor key={account.data.version} account={account.data} roles={roles.data} />
      ) : null}
    </>
  );
}

export function StaffDetail({ id }: { id: string }) {
  const canRead = useCan(Permission.identity.accounts.read);
  return (
    <>
      <Link href="/staff" className="text-primary underline">
        Back to staff
      </Link>
      {canRead ? <Detail id={id} /> : <NoAccessState />}
    </>
  );
}
