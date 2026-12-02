'use client';

import { Permission, useCan } from '@parocare/permissions';
import {
  DataTable,
  EmptyState,
  NoAccessState,
  PageHeader,
  StatusBadge,
  type StatusTone,
} from '@parocare/ui';
import Link from 'next/link';

import { useRecord, type Data } from '../../records/api';
import { dayLabel, timeRange } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';

type Item = Data<'/api/v1/coverage'>[number];

const statuses: Record<Item['status'], { label: string; tone: StatusTone }> = {
  uncovered: { label: 'Uncovered', tone: 'warning' },
  offered: { label: 'Offers waiting', tone: 'info' },
  accepted: { label: 'Accepted, confirm', tone: 'success' },
  escalated: { label: 'Escalated', tone: 'error' },
  problem: { label: 'Problem', tone: 'error' },
};

function Queue() {
  const queue = useRecord<Item[]>('/coverage');
  return (
    <Loaded query={queue}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState title="Everything is covered" message="For the next four weeks." />
        ) : (
          <DataTable
            caption="Visits needing cover"
            rows={items}
            rowKey={(item) => item.visit.id}
            columns={[
              {
                header: 'Visit',
                cell: ({ visit }) => (
                  <Link
                    href={`/coverage/${visit.id}`}
                    className="font-medium text-primary underline"
                  >
                    {dayLabel(visit.date)} · {timeRange(visit)} · {visit.clientName}
                  </Link>
                ),
              },
              { header: 'Reason', cell: (item) => item.reason },
              {
                header: 'Offers',
                cell: (item) =>
                  `${item.pendingOffers} waiting${
                    item.acceptedOffers ? `, ${item.acceptedOffers} accepted` : ''
                  }`,
              },
              {
                header: 'Status',
                cell: (item) => (
                  <StatusBadge tone={statuses[item.status].tone}>
                    {statuses[item.status].label}
                  </StatusBadge>
                ),
              },
            ]}
          />
        )
      }
    </Loaded>
  );
}

export function CoverageList() {
  const canRead = useCan(Permission.coverage.callOffs.read);
  return (
    <>
      <PageHeader
        title="Coverage"
        description="Open visits, call-offs and offers. An unanswered offer is never cover."
      />
      {canRead ? <Queue /> : <NoAccessState />}
    </>
  );
}
