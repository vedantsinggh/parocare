'use client';

import { ApiError } from '@parocare/api';
import { PlatformPermission, useCan } from '@parocare/permissions/platform';
import { DataTable, EmptyState, ErrorState, LoadingState, PageHeader, Pagination, StatusBadge } from '@parocare/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { supportSessionsApi } from './api';
import type { SupportSession, SupportSessionStatus } from './types';

const columns = [
  {
    header: 'Session',
    cell: (session: SupportSession) => (
      <Link className="font-medium underline-offset-4 hover:underline" href={`/support-sessions/${session.id}`}>
        {session.id.slice(0, 8)}…
      </Link>
    ),
  },
  { header: 'Agency', cell: (session: SupportSession) => <Link className="font-mono text-xs underline" href={`/agencies/${session.tenantId}`}>{session.tenantId}</Link> },
  { header: 'Operator', cell: (session: SupportSession) => <span className="font-mono text-xs">{session.operatorId}</span> },
  { header: 'Status', cell: (session: SupportSession) => <StatusBadge tone={session.status === 'active' ? 'success' : session.status === 'expired' ? 'warning' : 'neutral'}>{session.status}</StatusBadge> },
  { header: 'Started', cell: (session: SupportSession) => new Date(session.createdAt).toLocaleString() },
] as const;

export function SupportSessionList() {
  const canRead = useCan(PlatformPermission.supportSessions.read);
  const [status, setStatus] = useState<SupportSessionStatus | ''>('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['platform-support-sessions', page, status],
    queryFn: () => supportSessionsApi.list({ page, limit: 20, ...(status ? { status } : {}) }),
    enabled: canRead,
  });

  if (!canRead) return <EmptyState title="You don’t have support-session access" />;
  if (query.isPending) return <LoadingState label="Loading support sessions" />;
  if (query.isError) {
    return <ErrorState message={query.error instanceof ApiError ? query.error.message : 'Could not load support sessions.'} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Support sessions" description="Review persisted support access and its lifecycle." />
      <div className="flex flex-col gap-1 sm:max-w-xs">
        <label htmlFor="support-status" className="text-sm font-medium">Status</label>
        <select id="support-status" className="h-10 rounded-md border border-border-strong bg-card px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value as SupportSessionStatus | ''); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="ended">Ended</option>
        </select>
      </div>
      {query.data.items.length === 0 ? (
        <EmptyState title="No support sessions" message="Starting a support session from an agency record will show it here." />
      ) : (
        <>
          <DataTable caption="Support sessions" columns={columns} rows={query.data.items} rowKey={(session) => session.id} />
          <Pagination page={page} pageSize={query.data.pagination.pageSize} totalItems={query.data.pagination.totalItems} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
