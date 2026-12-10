'use client';

import { Permission, useCan } from '@parocare/permissions';
import { DataTable, NoAccessState, PageHeader, StatusBadge } from '@parocare/ui';
import Link from 'next/link';

import { useRecord } from '../../records/api';
import { hoursText } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';
import { formatDate } from '../../records/values';
import { STATUSES, spanOf, type Period } from './model';

function Periods() {
  const periods = useRecord<Period[]>('/timesheets');
  return (
    <Loaded query={periods}>
      {(rows) => (
        <DataTable
          caption="Pay periods"
          rows={rows}
          rowKey={spanOf}
          columns={[
            {
              header: 'Period',
              cell: (period) => (
                <Link href={`/timesheets/${spanOf(period)}`} className="text-primary underline">
                  {formatDate(period.startsOn)} to {formatDate(period.endsOn)}
                </Link>
              ),
            },
            { header: 'Caregivers', numeric: true, cell: (period) => period.caregivers },
            { header: 'Worked', numeric: true, cell: (period) => hoursText(period.actualMinutes) },
            {
              header: 'To review',
              numeric: true,
              cell: (period) => period.needsReview || '—',
            },
            {
              header: 'Status',
              cell: (period) => (
                <StatusBadge tone={STATUSES[period.status].tone}>
                  {STATUSES[period.status].label}
                </StatusBadge>
              ),
            },
          ]}
        />
      )}
    </Loaded>
  );
}

export function TimesheetsPage() {
  const canRead = useCan(Permission.timesheets.periods.read);
  return (
    <>
      <PageHeader
        title="Timesheets"
        description="Hours worked in each pay period. Submit a period once every visit in it has been checked, then an owner or admin approves it."
      />
      {canRead ? <Periods /> : <NoAccessState />}
    </>
  );
}
