'use client';

import { DataTable, ErrorState, LoadingState, PageHeader, StatusBadge } from '@parocare/ui';
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';

async function readStatus() {
  const checks = [
    { name: 'API', path: '/health' },
    { name: 'Database', path: '/ready' },
  ];
  return Promise.all(
    checks.map(async ({ name, path }) => ({ name, ...(await api.get<{ status: string }>(path)) })),
  );
}

export function Preview() {
  const status = useQuery({ queryKey: ['platform-status'], queryFn: readStatus });
  return (
    <>
      <PageHeader title="Development preview" description="Shell, components and API client" />
      {status.isPending ? <LoadingState label="Checking services" /> : null}
      {status.isError ? (
        <ErrorState message={status.error.message} onRetry={() => void status.refetch()} />
      ) : null}
      {status.data ? (
        <DataTable
          caption="Service status"
          rows={status.data}
          rowKey={(row) => row.name}
          columns={[
            { header: 'Service', cell: (row) => row.name },
            {
              header: 'Status',
              cell: (row) => <StatusBadge tone="success">{row.status}</StatusBadge>,
            },
          ]}
        />
      ) : null}
    </>
  );
}
