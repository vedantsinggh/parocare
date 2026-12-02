'use client';

import { ApiError } from '@parocare/api';
import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  NoAccessState,
  PageHeader,
  Pagination,
  TextField,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';

import { useAccounts } from '../api/accounts';
import { AccountStatus, roleLabel } from './account-status';
import { InviteDialog } from './invite-dialog';

const PAGE_SIZE = 20;

function Accounts() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const accounts = useAccounts({ page, pageSize: PAGE_SIZE, search });

  if (accounts.isPending) {
    return <LoadingState label="Loading staff" />;
  }
  if (accounts.isError) {
    return accounts.error instanceof ApiError && accounts.error.status === 403 ? (
      <NoAccessState />
    ) : (
      <ErrorState message={accounts.error.message} onRetry={() => void accounts.refetch()} />
    );
  }
  return (
    <>
      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(String(new FormData(event.currentTarget).get('q') ?? '').trim());
          setPage(1);
        }}
      >
        <TextField label="Search staff" name="q" type="search" defaultValue={search} />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {accounts.data.items.length === 0 ? (
        <EmptyState title="No staff match your search" />
      ) : (
        <DataTable
          caption="Staff"
          rows={accounts.data.items}
          rowKey={(account) => account.id}
          columns={[
            {
              header: 'Name',
              cell: (account) => (
                <Link href={`/staff/${account.id}`} className="font-medium text-primary underline">
                  {account.name}
                </Link>
              ),
            },
            { header: 'Email', cell: (account) => account.email },
            { header: 'Role', cell: (account) => account.roles.map(roleLabel).join(', ') },
            { header: 'Status', cell: (account) => <AccountStatus status={account.status} /> },
          ]}
        />
      )}
      <Pagination {...accounts.data.pagination} onPageChange={setPage} />
    </>
  );
}

export function StaffList() {
  const canRead = useCan(Permission.identity.accounts.read);
  return (
    <>
      <PageHeader
        title="Staff"
        description="Invite staff and manage their accounts"
        action={
          <Can need={Permission.identity.accounts.invite}>
            <InviteDialog />
          </Can>
        }
      />
      {canRead ? <Accounts /> : <NoAccessState />}
    </>
  );
}
