'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Alert, Button, DataTable, ErrorState, Pagination } from '@parocare/ui';
import { useState } from 'react';
import { toast } from 'sonner';

import { useFollowUpAction, useFollowUps } from './api';
import { dateTime, emailKindLabel } from './format';

const PAGE_SIZE = 10;

/** People email has not reached. Hidden while there are none. */
export function FollowUps() {
  const [page, setPage] = useState(1);
  const followUps = useFollowUps(page, PAGE_SIZE);
  const action = useFollowUpAction();
  const canResolve = useCan(Permission.notifications.deliveries.resolve);

  if (followUps.isError) {
    return (
      <ErrorState message={followUps.error.message} onRetry={() => void followUps.refetch()} />
    );
  }
  if (!followUps.data || followUps.data.pagination.totalItems === 0) {
    return null;
  }
  const run = (id: string, name: 'retry' | 'resolve') =>
    action.mutate(
      { id, action: name },
      {
        onSuccess: () =>
          toast.success(name === 'retry' ? 'Sending again' : 'Marked as followed up'),
      },
    );

  return (
    <section aria-labelledby="follow-ups" className="flex flex-col gap-3">
      <div>
        <h2 id="follow-ups" className="text-lg font-semibold">
          Phone follow-up needed
        </h2>
        <p className="text-muted-foreground">Email could not be delivered to these people.</p>
      </div>
      {action.error ? <Alert>{action.error.message}</Alert> : null}
      <DataTable
        caption="Phone follow-up needed"
        rows={followUps.data.items}
        rowKey={(item) => item.id}
        columns={[
          { header: 'Person', cell: (item) => item.recipientName },
          { header: 'Email', cell: (item) => item.recipientEmail },
          { header: 'Message', cell: (item) => emailKindLabel(item.kind) },
          { header: 'Attempts', numeric: true, cell: (item) => item.attempts },
          { header: 'Last tried', cell: (item) => dateTime(item.lastAttemptAt) },
          {
            header: 'Actions',
            cell: (item) =>
              canResolve ? (
                <div className="flex gap-2">
                  <Button variant="outline" size="small" onClick={() => run(item.id, 'retry')}>
                    Send again
                  </Button>
                  <Button size="small" onClick={() => run(item.id, 'resolve')}>
                    Followed up
                  </Button>
                </div>
              ) : null,
          },
        ]}
      />
      {followUps.data.pagination.totalItems > PAGE_SIZE ? (
        <Pagination {...followUps.data.pagination} onPageChange={setPage} />
      ) : null}
    </section>
  );
}
