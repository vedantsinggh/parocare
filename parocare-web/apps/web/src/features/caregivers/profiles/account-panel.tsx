'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Alert, Button } from '@parocare/ui';
import { toast } from 'sonner';
import { z } from 'zod';

import { useRecordPage, useWrite, type Data } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import type { Caregiver } from './model';

type Account = Data<'/api/v1/identity/accounts'>[number];

const schema = z.object({ userId: z.string().min(1, 'Choose an account') });

/** The account a caregiver signs in with. Only those who manage accounts see this. */
export function AccountPanel({ caregiver }: { caregiver: Caregiver }) {
  const canInvite = useCan(Permission.identity.accounts.invite);
  const accounts = useRecordPage<Account>('/identity/accounts', { pageSize: 100, sort: 'name' });
  const write = useWrite();
  const path = `/caregivers/${caregiver.id}`;
  const options = (accounts.data?.items ?? [])
    .filter((account) => account.roles.includes('caregiver'))
    .map((account) => ({ value: account.id, label: `${account.name} (${account.email})` }));
  const linked = accounts.data?.items.find((account) => account.id === caregiver.userId);
  const run = async (done: string, request: Parameters<typeof write.mutateAsync>[0]) => {
    try {
      await write.mutateAsync(request);
      toast.success(done);
    } catch {
      // Shown below.
    }
  };

  return (
    <section
      aria-label="Sign-in account"
      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
    >
      <h2 className="font-semibold">Sign-in account</h2>
      {write.error ? <Alert>{write.error.message}</Alert> : null}
      {caregiver.userId ? (
        <>
          <p>{linked ? `${linked.email} · ${linked.status}` : 'Linked'}</p>
          <div>
            <Button
              variant="outline"
              loading={write.isPending}
              onClick={() =>
                void run('Account unlinked', {
                  method: 'PUT',
                  path: `${path}/account`,
                  body: { userId: null, version: caregiver.version },
                })
              }
            >
              Unlink account
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground">
            Without one, this caregiver cannot see their schedule or receive notices.
          </p>
          <div className="flex flex-wrap gap-2">
            {canInvite ? (
              <Button
                loading={write.isPending}
                onClick={() =>
                  void run('Invitation sent', { method: 'POST', path: `${path}/invitation` })
                }
              >
                Invite to sign in
              </Button>
            ) : null}
            {options.length > 0 ? (
              <FormDialog
                title="Link an existing account"
                trigger={<Button variant="outline">Link existing account</Button>}
                schema={schema}
                initial={{ userId: options[0]?.value ?? '' }}
                fields={[{ name: 'userId', label: 'Account', type: 'select', options }]}
                write={({ userId }) => ({
                  method: 'PUT',
                  path: `${path}/account`,
                  body: { userId, version: caregiver.version },
                })}
                done="Account linked"
              />
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
