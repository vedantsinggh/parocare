'use client';

import { Can, Permission } from '@parocare/permissions';
import { Button, Drawer } from '@parocare/ui';
import { z } from 'zod';

import { useRecord } from '../../records/api';
import { FormDialog, type Field } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { required } from '../../records/values';
import type { CredentialType } from './model';

const schema = z.object({ name: required('a name', 150), mandatory: z.boolean() });
const fields: readonly Field[] = [
  { name: 'name', label: 'Credential name' },
  { name: 'mandatory', label: 'Required of every caregiver', type: 'checkbox' },
];

/** The agency decides which credentials exist; none are assumed. */
export function CredentialTypes() {
  const types = useRecord<CredentialType[]>('/credential-types');
  return (
    <Drawer
      title="Credential types"
      description="The credentials your agency tracks"
      trigger={<Button variant="outline">Credential types</Button>}
    >
      <Loaded query={types}>
        {(items) => (
          <ul className="flex flex-col gap-2">
            {items.length === 0 ? <li className="text-muted-foreground">None yet</li> : null}
            {items.map((type) => (
              <li key={type.id} className="flex items-center justify-between gap-2">
                <span>
                  {type.name}
                  {type.mandatory ? ' · required' : ''}
                </span>
                <Can need={Permission.caregivers.credentials.update}>
                  <FormDialog
                    title="Edit credential type"
                    trigger={
                      <Button variant="ghost" size="small" aria-label={`Edit ${type.name}`}>
                        Edit
                      </Button>
                    }
                    schema={schema}
                    fields={fields}
                    initial={{ name: type.name, mandatory: type.mandatory }}
                    write={(values) => ({
                      method: 'PATCH',
                      path: `/credential-types/${type.id}`,
                      body: { ...values, version: type.version },
                    })}
                    done="Credential type saved"
                  />
                </Can>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      <Can need={Permission.caregivers.credentials.create}>
        <FormDialog
          title="Add credential type"
          trigger={<Button>Add credential type</Button>}
          schema={schema}
          fields={fields}
          initial={{ name: '', mandatory: false }}
          write={(values) => ({ method: 'POST', path: '/credential-types', body: values })}
          done="Credential type added"
        />
      </Can>
    </Drawer>
  );
}
