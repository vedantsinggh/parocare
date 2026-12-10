'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Button, EmptyState, NoAccessState, PageHeader, StatusBadge } from '@parocare/ui';
import { z } from 'zod';

import { useRecord, type Data } from '../records/api';
import { FormDialog } from '../records/form-dialog';
import { Loaded } from '../records/query-state';
import { blankToNull, formatDate, optional, requiredDate } from '../records/values';

type Request = Data<'/api/v1/me/time-off'>[number];

const schema = z.object({ startsOn: requiredDate, endsOn: requiredDate, reason: optional(500) });
const labels = {
  pending: { label: 'Waiting', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  declined: { label: 'Declined', tone: 'neutral' },
} as const;

function Requests() {
  const requests = useRecord<Request[]>('/me/time-off');
  return (
    <Loaded query={requests}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState title="No time off requested" />
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div className="flex flex-col gap-0.5">
                  <span>
                    {formatDate(item.startsOn)}
                    {item.endsOn === item.startsOn ? '' : ` – ${formatDate(item.endsOn)}`}
                    {item.reason ? ` · ${item.reason}` : ''}
                  </span>
                  {item.status === 'declined' && item.decisionReason ? (
                    <span className="text-xs text-muted-foreground">
                      Decline reason: {item.decisionReason}
                    </span>
                  ) : null}
                </div>
                <StatusBadge tone={labels[item.status].tone}>
                  {labels[item.status].label}
                </StatusBadge>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

export function MyTimeOff() {
  const canRequest = useCan(Permission.selfService.timeOff.create);
  return (
    <>
      <PageHeader
        title="My time off"
        action={
          canRequest ? (
            <FormDialog
              title="Request time off"
              trigger={<Button>Request time off</Button>}
              schema={schema}
              initial={{ startsOn: '', endsOn: '', reason: '' }}
              fields={[
                { name: 'startsOn', label: 'First day', type: 'date' },
                { name: 'endsOn', label: 'Last day', type: 'date' },
                { name: 'reason', label: 'Reason' },
              ]}
              write={(values) => ({
                method: 'POST',
                path: '/me/time-off',
                body: { ...values, reason: blankToNull(values.reason) },
              })}
              done="Request sent"
              submit="Send request"
            />
          ) : null
        }
      />
      {canRequest ? <Requests /> : <NoAccessState />}
    </>
  );
}
