'use client';

import { Alert, Button } from '@parocare/ui';
import { z } from 'zod';

import { useRecord } from '../../records/api';
import { timeText } from '../../records/clock-text';
import { FormDialog } from '../../records/form-dialog';
import { formatDate, required } from '../../records/values';
import { STATUSES, statusOptions, type AffectedVisit, type Client } from './model';

const schema = z.object({
  status: z.enum(['inquiry', 'active', 'on_hold', 'hospitalized', 'discharged']),
  reason: required('a reason', 500),
});

function Impact({ clientId }: { clientId: string }) {
  const impact = useRecord<AffectedVisit[]>(`/clients/${clientId}/status-impact`);
  return (
    <section aria-label="Impact on future visits" className="rounded-md border bg-muted p-3">
      <p className="font-medium">Impact on future visits</p>
      {impact.error ? <Alert>{impact.error.message}</Alert> : null}
      {impact.data?.length === 0 ? <p>No future visits are scheduled.</p> : null}
      <ul>
        {impact.data?.map((visit) => (
          <li key={visit.visitId}>
            {formatDate(visit.date)} {timeText(visit.startMinute)} — flagged for handling
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">Past visits stay as they are. Nothing is cancelled.</p>
    </section>
  );
}

export function StatusDialog({ client }: { client: Client }) {
  const options = statusOptions.filter((option) => option.value !== client.status);
  return (
    <FormDialog
      title="Change client status"
      description={`${client.name} · currently ${STATUSES[client.status].label.toLowerCase()}`}
      trigger={<Button>Change status</Button>}
      schema={schema}
      initial={{ status: (options[0]?.value ?? 'active') as Client['status'], reason: '' }}
      notice={<Impact clientId={client.id} />}
      fields={[
        { name: 'status', label: 'New status', type: 'select', options },
        { name: 'reason', label: 'Reason', type: 'textarea' },
      ]}
      write={(values) => ({
        method: 'POST',
        path: `/clients/${client.id}/status`,
        body: { ...values, version: client.version },
      })}
      done="Status changed"
      submit="Confirm status"
    />
  );
}
