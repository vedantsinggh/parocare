'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  DataTable,
  EmptyState,
  NoAccessState,
  PageHeader,
  Pagination,
  StatusBadge,
  Tabs,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';

import { useRecordPage } from '../../records/api';
import { Loaded } from '../../records/query-state';
import { ReportIncident } from './incident-form';
import { SEVERITIES, STATUSES, incidentNumber, type Incident } from './model';

function List({ status }: { status: Incident['status'] }) {
  const [page, setPage] = useState(1);
  const incidents = useRecordPage<Incident>('/incidents', { status, page, pageSize: 25 });
  return (
    <Loaded query={incidents}>
      {(result) =>
        result.items.length === 0 ? (
          <EmptyState title={status === 'open' ? 'No open incidents' : 'Nothing resolved yet'} />
        ) : (
          <>
            <DataTable
              caption={status === 'open' ? 'Open incidents' : 'Resolved incidents'}
              rows={result.items}
              rowKey={(row) => row.id}
              columns={[
                {
                  header: 'Incident',
                  cell: (row) => (
                    <Link href={`/incidents/${row.id}`} className="text-primary underline">
                      {incidentNumber(row)} · {row.summary}
                    </Link>
                  ),
                },
                {
                  header: 'Severity',
                  cell: (row) => (
                    <StatusBadge tone={SEVERITIES[row.severity].tone}>
                      {SEVERITIES[row.severity].label}
                    </StatusBadge>
                  ),
                },
                { header: 'Client', cell: (row) => row.clientName ?? '—' },
                { header: 'Caregiver', cell: (row) => row.caregiverName ?? '—' },
                { header: 'Owner', cell: (row) => row.ownerName ?? 'Nobody yet' },
                {
                  header: 'Reported',
                  cell: (row) => new Date(row.reportedAt).toLocaleDateString('en-CA'),
                },
                {
                  header: 'Status',
                  cell: (row) => (
                    <StatusBadge tone={STATUSES[row.status].tone}>
                      {STATUSES[row.status].label}
                    </StatusBadge>
                  ),
                },
              ]}
            />
            <Pagination {...result.pagination} onPageChange={setPage} />
          </>
        )
      }
    </Loaded>
  );
}

export function IncidentsPage() {
  const canRead = useCan(Permission.incidents.records.read);
  return (
    <>
      <PageHeader
        title="Incidents"
        description="Record what happened, who follows it up, what was done and how it ended."
        action={
          <Can need={Permission.incidents.records.create}>
            <ReportIncident />
          </Can>
        }
      />
      {canRead ? (
        <Tabs
          label="Incidents"
          tabs={[
            { value: 'open', label: 'Open', content: <List status="open" /> },
            { value: 'resolved', label: 'Resolved', content: <List status="resolved" /> },
          ]}
        />
      ) : (
        <NoAccessState />
      )}
    </>
  );
}
