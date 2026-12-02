'use client';

import { Can, Permission } from '@parocare/permissions';
import { Button, DataTable, EmptyState } from '@parocare/ui';
import { z } from 'zod';

import { useRecord } from '../../records/api';
import { FormDialog, type Field } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { blankToNull, formatDate, optionalDate, requiredDate } from '../../records/values';
import { ENGAGEMENTS, type Engagement } from './model';

const schema = z.object({
  type: z.enum(['employee', 'contractor']),
  startsOn: requiredDate,
  endsOn: optionalDate,
});
const fields: readonly Field[] = [
  {
    name: 'type',
    label: 'Type',
    type: 'select',
    options: Object.entries(ENGAGEMENTS).map(([value, label]) => ({ value, label })),
  },
  { name: 'startsOn', label: 'Starts', type: 'date' },
  { name: 'endsOn', label: 'Ends', type: 'date', hint: 'Leave blank if ongoing' },
];

export function EngagementsTab({ caregiverId }: { caregiverId: string }) {
  const path = `/caregivers/${caregiverId}/engagements`;
  const engagements = useRecord<Engagement[]>(path);
  const body = (values: z.infer<typeof schema>) => ({
    ...values,
    endsOn: blankToNull(values.endsOn),
  });

  return (
    <>
      <Can need={Permission.caregivers.engagements.update}>
        <div>
          <FormDialog
            title="Add engagement"
            trigger={<Button variant="outline">Add engagement</Button>}
            schema={schema}
            fields={fields}
            initial={{ type: 'employee' as Engagement['type'], startsOn: '', endsOn: '' }}
            write={(values) => ({ method: 'POST', path, body: body(values) })}
            done="Engagement added"
          />
        </div>
      </Can>
      <Loaded query={engagements}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              title="No engagement recorded"
              message="Visits cannot be assigned until there is one."
            />
          ) : (
            <DataTable
              caption="Engagements"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                { header: 'Type', cell: (item) => ENGAGEMENTS[item.type] },
                { header: 'Starts', cell: (item) => formatDate(item.startsOn) },
                { header: 'Ends', cell: (item) => formatDate(item.endsOn) || 'Ongoing' },
                {
                  header: 'Actions',
                  cell: (item) => (
                    <Can need={Permission.caregivers.engagements.update}>
                      <FormDialog
                        title="Edit engagement"
                        trigger={
                          <Button
                            variant="outline"
                            size="small"
                            aria-label={`Edit engagement from ${item.startsOn}`}
                          >
                            Edit
                          </Button>
                        }
                        schema={schema}
                        fields={fields}
                        initial={{
                          type: item.type,
                          startsOn: item.startsOn,
                          endsOn: item.endsOn ?? '',
                        }}
                        write={(values) => ({
                          method: 'PATCH',
                          path: `${path}/${item.id}`,
                          body: { ...body(values), version: item.version },
                        })}
                        done="Engagement saved"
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
