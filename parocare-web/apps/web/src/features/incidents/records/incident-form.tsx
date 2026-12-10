'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Button } from '@parocare/ui';
import { z } from 'zod';

import { useRecordPage, type Data } from '../../records/api';
import type { Client } from '../../clients/records/model';
import { FormDialog, type Field } from '../../records/form-dialog';
import { blankToNull, optional, required } from '../../records/values';
import { SEVERITIES, type IncidentDetail } from './model';

type Account = Data<'/api/v1/identity/accounts'>[number];
type Caregiver = { id: string; name: string };

const schema = z.object({
  summary: required('a short summary'),
  description: optional(5000),
  severity: z.enum(['low', 'medium', 'high']),
  ownerId: z.string(),
  clientId: z.string(),
  caregiverId: z.string(),
});
type Values = z.infer<typeof schema>;

const none = (label: string) => ({ value: '', label });

/** Pick lists for owner, client and caregiver; any the user may not read stay empty. */
function useChoices() {
  const canAccounts = useCan(Permission.identity.accounts.read);
  const accounts = useRecordPage<Account>('/identity/accounts', { pageSize: 100, sort: 'name' });
  const clients = useRecordPage<Client>('/clients', { pageSize: 100, direction: 'asc' });
  const caregivers = useRecordPage<Caregiver>('/caregivers', { pageSize: 100, direction: 'asc' });
  const staff = canAccounts
    ? (accounts.data?.items ?? []).filter(
        (account) =>
          account.status === 'active' && account.roles.some((role) => role !== 'caregiver'),
      )
    : [];
  return {
    owners: [none('Nobody yet'), ...staff.map((item) => ({ value: item.id, label: item.name }))],
    clients: [
      none('None'),
      ...(clients.data?.items ?? []).map((item) => ({ value: item.id, label: item.name })),
    ],
    caregivers: [
      none('None'),
      ...(caregivers.data?.items ?? []).map((item) => ({ value: item.id, label: item.name })),
    ],
  };
}

function useFields(): readonly Field[] {
  const choices = useChoices();
  return [
    { name: 'summary', label: 'What happened, in a line' },
    { name: 'description', label: 'Details', type: 'textarea' },
    {
      name: 'severity',
      label: 'Severity',
      type: 'select',
      options: Object.entries(SEVERITIES).map(([value, { label }]) => ({ value, label })),
    },
    {
      name: 'ownerId',
      label: 'Owner (who follows it up)',
      type: 'select',
      options: choices.owners,
    },
    { name: 'clientId', label: 'Client', type: 'select', options: choices.clients },
    { name: 'caregiverId', label: 'Caregiver', type: 'select', options: choices.caregivers },
  ];
}

const body = (values: Values, visitId: string | null) => ({
  summary: values.summary,
  description: blankToNull(values.description),
  severity: values.severity,
  ownerId: blankToNull(values.ownerId),
  clientId: blankToNull(values.clientId),
  caregiverId: blankToNull(values.caregiverId),
  visitId,
});

const blank: Values = {
  summary: '',
  description: '',
  severity: 'medium',
  ownerId: '',
  clientId: '',
  caregiverId: '',
};

export function ReportIncident() {
  const fields = useFields();
  return (
    <FormDialog
      title="Report an incident"
      description="For example a fall, a complaint, a medication mistake or a safety worry."
      trigger={<Button>Report incident</Button>}
      schema={schema}
      fields={fields}
      initial={blank}
      write={(values) => ({ method: 'POST', path: '/incidents', body: body(values, null) })}
      done="Incident recorded"
    />
  );
}

export function EditIncident({ incident }: { incident: IncidentDetail }) {
  const fields = useFields();
  return (
    <FormDialog
      title="Edit incident"
      description="Changes to the severity or owner are added to the timeline."
      trigger={<Button variant="outline">Edit</Button>}
      schema={schema}
      fields={fields}
      initial={{
        summary: incident.summary,
        description: incident.description ?? '',
        severity: incident.severity,
        ownerId: incident.ownerId ?? '',
        clientId: incident.clientId ?? '',
        caregiverId: incident.caregiverId ?? '',
      }}
      write={(values) => ({
        method: 'PATCH',
        path: `/incidents/${incident.id}`,
        body: { ...body(values, incident.visitId), version: incident.version },
      })}
      done="Incident saved"
    />
  );
}
