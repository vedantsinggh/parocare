'use client';

import { ApiError } from '@parocare/api';
import { useCan } from '@parocare/permissions/platform';
import { Button, DataTable, EmptyState, ErrorState, Input, LoadingState, PageHeader, Pagination, StatusBadge } from '@parocare/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { PlatformPermission } from '@parocare/permissions/platform';

import { agenciesApi, type Agency } from './api';

const columns = [
  {
    header: 'Agency',
    cell: (agency: Agency) => (
      <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/agencies/${agency.id}`}>
        {agency.name}
      </Link>
    ),
  },
  {
    header: 'Status',
    cell: (agency: Agency) => (
      <StatusBadge tone={agency.status === 'active' ? 'success' : 'warning'}>
        {agency.status}
      </StatusBadge>
    ),
  },
  {
    header: 'Created',
    cell: (agency: Agency) => new Date(agency.createdAt).toLocaleDateString(),
  },
] as const;

export function AgencyDirectory() {
  const canRead = useCan(PlatformPermission.agencies.read);
  const canCreate = useCan(PlatformPermission.agencies.create);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'active' | 'suspended' | ''>('');
  const [page, setPage] = useState(1);
  const result = useQuery({
    queryKey: ['platform-agencies', page, search, status],
    queryFn: () => agenciesApi.list({ page, limit: 20, ...(search ? { search } : {}), ...(status ? { status } : {}) }),
    enabled: canRead,
  });

  if (!canRead) return <EmptyState title="You don’t have agency directory access" />;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  }

  const errorMessage = result.error instanceof ApiError ? result.error.message : 'Could not load agencies.';
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Agencies"
        description="Find and manage Parocare agencies."
        action={canCreate ? <Button asChild><Link href="/agencies/new">Create agency</Link></Button> : undefined}
      />
      <form onSubmit={submitSearch} className="flex flex-wrap items-end gap-3">
        <div className="w-full max-w-sm">
          <label htmlFor="agency-search" className="mb-1 block text-sm font-medium">Search agencies</label>
          <Input id="agency-search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="agency-status" className="text-sm font-medium">Status</label>
          <select id="agency-status" className="h-10 rounded-md border border-border-strong bg-card px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      {result.isPending ? <LoadingState label="Loading agencies" /> : null}
      {result.isError ? <ErrorState message={errorMessage} onRetry={() => void result.refetch()} /> : null}
      {result.isSuccess && result.data.items.length === 0 ? (
        <EmptyState title="No agencies found" message="Try a different search or create an agency." />
      ) : null}
      {result.isSuccess && result.data.items.length > 0 ? (
        <>
          <DataTable caption="Agency directory" columns={columns} rows={result.data.items} rowKey={(agency) => agency.id} />
          <Pagination
            page={page}
            pageSize={result.data.pagination.pageSize}
            totalItems={result.data.pagination.totalItems}
            onPageChange={setPage}
          />
        </>
      ) : null}
    </div>
  );
}
