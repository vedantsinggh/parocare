'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import { Button, Details } from '@parocare/ui';
import { z } from 'zod';

import { useRecord, useRecordPage, type Data } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { blankToNull, optional, toList } from '../../records/values';
import type { Requirements } from './model';

type CredentialType = Data<'/api/v1/credential-types'>[number];
type Caregiver = Data<'/api/v1/caregivers'>[number];

const schema = z.object({
  serviceType: optional(),
  careNotes: optional(5000),
  requiredCredentialTypeIds: z.array(z.string()),
  requiredSkills: optional(2000),
  excludedCaregiverIds: z.array(z.string()),
});

export function RequirementsTab({ clientId }: { clientId: string }) {
  const path = `/clients/${clientId}/requirements`;
  const requirements = useRecord<Requirements>(path);
  const types = useRecord<CredentialType[]>('/credential-types');
  const canSeeCaregivers = useCan(Permission.caregivers.profiles.read);
  // The first hundred by name covers the pilot size.
  const caregivers = useRecordPage<Caregiver>('/caregivers', { pageSize: 100, direction: 'asc' });

  const typeOptions = (types.data ?? []).map((type) => ({ value: type.id, label: type.name }));
  const caregiverOptions = (caregivers.data?.items ?? []).map((item) => ({
    value: item.id,
    label: item.name,
  }));
  const names = (
    ids: readonly string[],
    options: ReadonlyArray<{ value: string; label: string }>,
  ) =>
    ids.map((id) => options.find((option) => option.value === id)?.label ?? 'Unknown').join(', ');

  return (
    <Loaded query={requirements}>
      {(current) => (
        <>
          <Details
            items={[
              ['Service', current.serviceType],
              ['Care requirements', current.careNotes],
              ['Required credentials', names(current.requiredCredentialTypeIds, typeOptions)],
              ['Required skills', current.requiredSkills.join(', ')],
              [
                'Do not assign',
                canSeeCaregivers
                  ? names(current.excludedCaregiverIds, caregiverOptions)
                  : `${current.excludedCaregiverIds.length} caregivers`,
              ],
            ]}
          />
          {/* Saving needs the caregiver list, or exclusions could be silently dropped. */}
          {canSeeCaregivers && types.data && caregivers.data ? (
            <Can need={Permission.clients.requirements.update}>
              <div>
                <FormDialog
                  title="Edit care requirements"
                  trigger={<Button variant="outline">Edit requirements</Button>}
                  schema={schema}
                  initial={{
                    serviceType: current.serviceType ?? '',
                    careNotes: current.careNotes ?? '',
                    requiredCredentialTypeIds: current.requiredCredentialTypeIds,
                    requiredSkills: current.requiredSkills.join(', '),
                    excludedCaregiverIds: current.excludedCaregiverIds,
                  }}
                  fields={[
                    { name: 'serviceType', label: 'Service' },
                    { name: 'careNotes', label: 'Care requirements', type: 'textarea' },
                    {
                      name: 'requiredCredentialTypeIds',
                      label: 'Required credentials',
                      type: 'checks',
                      options: typeOptions,
                    },
                    {
                      name: 'requiredSkills',
                      label: 'Required skills',
                      hint: 'Separate with commas',
                    },
                    {
                      name: 'excludedCaregiverIds',
                      label: 'Do not assign',
                      type: 'checks',
                      options: caregiverOptions,
                    },
                  ]}
                  write={(values) => ({
                    method: 'PUT',
                    path,
                    body: {
                      serviceType: blankToNull(values.serviceType),
                      careNotes: blankToNull(values.careNotes),
                      requiredCredentialTypeIds: values.requiredCredentialTypeIds,
                      requiredSkills: toList(values.requiredSkills),
                      excludedCaregiverIds: values.excludedCaregiverIds,
                      version: current.version,
                    },
                  })}
                  done="Requirements saved"
                />
              </div>
            </Can>
          ) : null}
        </>
      )}
    </Loaded>
  );
}
