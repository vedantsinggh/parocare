'use client';

import { Permission, useCan } from '@parocare/permissions';
import { DataTable, EmptyState, NoAccessState, PageHeader, StatusBadge, Tabs } from '@parocare/ui';

import { useRecord } from '../../records/api';
import { dayLabel, timeRange } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';
import { ACTIONS, type Checked } from './model';
import { ReviewDialog } from './review-dialog';

function Queue({ state }: { state: 'open' | 'reviewed' }) {
  const items = useRecord<Checked[]>(`/verification/exceptions?state=${state}`);
  const canReview = useCan(Permission.verification.exceptions.review);
  return (
    <Loaded query={items}>
      {(rows) =>
        rows.length === 0 ? (
          <EmptyState
            title={state === 'open' ? 'Nothing to review' : 'No decisions yet'}
            message="Covers the last two months."
          />
        ) : (
          <DataTable
            caption={state === 'open' ? 'Visits to review' : 'Reviewed visits'}
            rows={rows}
            rowKey={(row) => row.visit.id}
            columns={[
              {
                header: 'Visit',
                cell: ({ visit }) =>
                  `${dayLabel(visit.date)} · ${visit.clientName} / ${visit.caregiverName ?? 'nobody'}`,
              },
              {
                header: 'Issue',
                cell: ({ outcome }) =>
                  outcome.exceptions.map((item) => item.message).join('. ') || '—',
              },
              { header: 'Scheduled', cell: ({ visit }) => timeRange(visit) },
              {
                header: 'Actual',
                numeric: true,
                cell: ({ outcome }) =>
                  outcome.actualMinutes === null ? '—' : `${outcome.actualMinutes} min`,
              },
              {
                header: 'Status',
                cell: ({ outcome }) =>
                  outcome.review ? (
                    <StatusBadge tone="success">{ACTIONS[outcome.review.action]}</StatusBadge>
                  ) : (
                    <StatusBadge tone="warning">Needs review</StatusBadge>
                  ),
              },
              ...(canReview
                ? [
                    {
                      header: 'Actions',
                      cell: ({ visit }: Checked) => (
                        <ReviewDialog
                          visitId={visit.id}
                          label={`${dayLabel(visit.date)} ${visit.clientName}`}
                        />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )
      }
    </Loaded>
  );
}

export function VisitsPage() {
  const canRead = useCan(Permission.verification.exceptions.read);
  return (
    <>
      <PageHeader
        title="Visit verification"
        description="Late starts, early finishes, missed visits and missing clock-outs. Corrections keep the original record."
      />
      {canRead ? (
        <Tabs
          label="Verification"
          tabs={[
            { value: 'open', label: 'To review', content: <Queue state="open" /> },
            { value: 'reviewed', label: 'Reviewed', content: <Queue state="reviewed" /> },
          ]}
        />
      ) : (
        <NoAccessState />
      )}
    </>
  );
}
