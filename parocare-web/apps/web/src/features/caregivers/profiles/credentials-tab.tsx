'use client';

import { Can, Permission } from '@parocare/permissions';
import { Button, DataTable, EmptyState, StatusBadge } from '@parocare/ui';
import { z } from 'zod';

import { useRecord } from '../../records/api';
import { FormDialog, type Field } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { blankToNull, formatDate, optional, optionalDate } from '../../records/values';
import { CREDENTIAL_STATUSES, type Credential, type CredentialType } from './model';

const schema = z.object({
  credentialTypeId: z.string().min(1, 'Choose a credential'),
  reference: optional(),
  issuedOn: optionalDate,
  expiresOn: optionalDate,
});
type Values = z.infer<typeof schema>;

const body = (values: Values) => ({
  credentialTypeId: values.credentialTypeId,
  reference: blankToNull(values.reference),
  issuedOn: blankToNull(values.issuedOn),
  expiresOn: blankToNull(values.expiresOn),
});

export function CredentialsTab({ caregiverId }: { caregiverId: string }) {
  const path = `/caregivers/${caregiverId}/credentials`;
  const credentials = useRecord<Credential[]>(path);
  const types = useRecord<CredentialType[]>('/credential-types');
  const fields: readonly Field[] = [
    {
      name: 'credentialTypeId',
      label: 'Credential',
      type: 'select',
      options: (types.data ?? []).map((type) => ({ value: type.id, label: type.name })),
    },
    { name: 'reference', label: 'Certificate number' },
    { name: 'issuedOn', label: 'Issued', type: 'date' },
    { name: 'expiresOn', label: 'Expires', type: 'date', hint: 'Last valid day' },
  ];
  const first = types.data?.[0]?.id;

  return (
    <>
      <Can need={Permission.caregivers.credentials.create}>
        {first ? (
          <div>
            <FormDialog
              title="Add credential"
              trigger={<Button variant="outline">Add credential</Button>}
              schema={schema}
              fields={fields}
              initial={{ credentialTypeId: first, reference: '', issuedOn: '', expiresOn: '' }}
              write={(values) => ({ method: 'POST', path, body: body(values) })}
              done="Credential added"
            />
          </div>
        ) : (
          <p className="text-muted-foreground">
            Add a credential type on the caregivers page first.
          </p>
        )}
      </Can>
      <Loaded query={credentials}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No credentials recorded" />
          ) : (
            <DataTable
              caption="Credentials"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                { header: 'Credential', cell: (item) => item.typeName },
                {
                  header: 'Status',
                  cell: (item) => (
                    <StatusBadge tone={CREDENTIAL_STATUSES[item.status].tone}>
                      {CREDENTIAL_STATUSES[item.status].label}
                    </StatusBadge>
                  ),
                },
                { header: 'Expires', cell: (item) => formatDate(item.expiresOn) || 'Never' },
                { header: 'Number', cell: (item) => item.reference ?? '—' },
                {
                  header: 'Actions',
                  cell: (item) => (
                    <Can need={Permission.caregivers.credentials.update}>
                      <FormDialog
                        title="Edit credential"
                        trigger={
                          <Button
                            variant="outline"
                            size="small"
                            aria-label={`Edit ${item.typeName}`}
                          >
                            Edit
                          </Button>
                        }
                        schema={schema}
                        fields={fields}
                        initial={{
                          credentialTypeId: item.credentialTypeId,
                          reference: item.reference ?? '',
                          issuedOn: item.issuedOn ?? '',
                          expiresOn: item.expiresOn ?? '',
                        }}
                        write={(values) => ({
                          method: 'PATCH',
                          path: `${path}/${item.id}`,
                          body: { ...body(values), version: item.version },
                        })}
                        done="Credential saved"
                      />
                    </Can>
                  ),
                },
              ]}
            />
          )
        }
      </Loaded>
    </>
  );
}
