'use client';

import { DataTable, EmptyState, Pagination } from '@parocare/ui';
import { useState } from 'react';

import { useRecordPage, type Data } from '../../records/api';
import { dayLabel, timeRange } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';

type Visit = Data<'/api/v1/clients/{id}/visits'>[number];

const labels: Record<Visit['status'], string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function VisitsTab({ clientId }: { clientId: string }) {
  const [page, setPage] = useState(1);
  const visits = useRecordPage<Visit>(`/clients/${clientId}/visits`, { page, pageSize: 20 });
  return (
    <Loaded query={visits}>
      {({ items, pagination }) =>
        items.length === 0 ? (
          <EmptyState title="No visits yet" />
        ) : (
          <>
            <DataTable
              caption="Visits"
              rows={items}
              rowKey={(visit) => visit.id}
              columns={[
                {
                  header: 'Date',
                  cell: (visit) => `${dayLabel(visit.date)} ${visit.date.slice(0, 4)}`,
                },
                { header: 'Time', cell: timeRange },
                { header: 'Caregiver', cell: (visit) => visit.caregiverName ?? 'Open' },
                { header: 'Status', cell: (visit) => labels[visit.status] },
              ]}
            />
            <Pagination {...pagination} onPageChange={setPage} />
          </>
        )
      }
    </Loaded>
  );
}
