'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  DataTable,
  EmptyState,
  NoAccessState,
  PageHeader,
  StatusBadge,
} from '@parocare/ui';
import Link from 'next/link';
import { toast } from 'sonner';
import { z } from 'zod';

import { useRecord, useWrite } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { blankToNull, formatDate, optional, requiredDate } from '../../records/values';
import { TIME_OFF_STATUSES, type AffectedVisit, type TimeOff } from './model';

function Impact({ id }: { id: string }) {
  const impact = useRecord<AffectedVisit[]>(`/time-off/${id}/impact`);
  if (!impact.data) {
    return impact.error ? <span>Unknown</span> : <span>Checking…</span>;
  }
  return <span>{impact.data.length === 0 ? 'None scheduled' : impact.data.length}</span>;
}

function Requests({ path, showName }: { path: string; showName: boolean }) {
  const requests = useRecord<TimeOff[]>(path);
  const decide = useWrite();
  const run = async (request: TimeOff, decision: 'approved' | 'declined') => {
    try {
      await decide.mutateAsync({
        method: 'POST',
        path: `/time-off/${request.id}/decision`,
        body: { decision, version: request.version },
      });
      toast.success(`Time off ${decision}`);
    } catch {
      // Shown below.
    }
  };

  return (
    <>
      {decide.error ? <Alert>{decide.error.message}</Alert> : null}
      <Loaded query={requests}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No time-off requests" />
          ) : (
            <DataTable
              caption="Time-off requests"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                ...(showName
                  ? [
                      {
                        header: 'Caregiver',
                        cell: (item: TimeOff) => (
                          <Link
                            href={`/caregivers/${item.caregiverId}`}
                            className="text-primary underline"
                          >
                            {item.caregiverName}
                          </Link>
                        ),
                      },
                    ]
                  : []),
                {
                  header: 'Dates',
                  cell: (item) =>
                    item.startsOn === item.endsOn
                      ? formatDate(item.startsOn)
                      : `${formatDate(item.startsOn)} – ${formatDate(item.endsOn)}`,
                },
                { header: 'Reason', cell: (item) => item.reason ?? '—' },
                { header: 'Affected visits', cell: (item) => <Impact id={item.id} /> },
                {
                  header: 'Status',
                  cell: (item) => (
                    <StatusBadge tone={TIME_OFF_STATUSES[item.status].tone}>
                      {TIME_OFF_STATUSES[item.status].label}
                    </StatusBadge>
                  ),
                },
                {
                  header: 'Actions',
                  cell: (item) =>
                    item.status === 'pending' ? (
                      <Can need={Permission.caregivers.timeOff.approve}>
                        <div className="flex gap-2">
                          <Button size="small" onClick={() => void run(item, 'approved')}>
                            Approve
                          </Button>
                          <Button
                            variant="outline"
                            size="small"
                            onClick={() => void run(item, 'declined')}
                          >
                            Decline
                          </Button>
                        </div>
                      </Can>
                    ) : null,
                },
              ]}
            />
          )
        }
      </Loaded>
    </>
  );
}

const schema = z.object({ startsOn: requiredDate, endsOn: requiredDate, reason: optional(500) });

export function TimeOffTab({ caregiverId }: { caregiverId: string }) {
  return (
    <>
      <Can need={Permission.caregivers.timeOff.create}>
        <div>
          <FormDialog
            title="Record time off"
            trigger={<Button variant="outline">Record time off</Button>}
            schema={schema}
            initial={{ startsOn: '', endsOn: '', reason: '' }}
            fields={[
              { name: 'startsOn', label: 'First day', type: 'date' },
              { name: 'endsOn', label: 'Last day', type: 'date' },
              { name: 'reason', label: 'Reason' },
            ]}
            write={(values) => ({
              method: 'POST',
              path: `/caregivers/${caregiverId}/time-off`,
              body: { ...values, reason: blankToNull(values.reason) },
            })}
            done="Time-off request added"
          />
        </div>
      </Can>
      <Requests path={`/time-off?caregiverId=${caregiverId}`} showName={false} />
    </>
  );
}

export function TimeOffInbox() {
  const canRead = useCan(Permission.caregivers.timeOff.read);
  return (
    <>
      <Link href="/caregivers" className="text-primary underline">
        Back to caregivers
      </Link>
      <PageHeader title="Time-off requests" description="Check affected visits before approving" />
      {canRead ? <Requests path="/time-off?status=pending" showName /> : <NoAccessState />}
    </>
  );
}
