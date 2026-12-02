'use client';

import { Can, Permission } from '@parocare/permissions';
import { Button, DataTable, EmptyState } from '@parocare/ui';

import { useRecord } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { locationBody, locationFields, locationSchema, locationValues } from './forms';
import type { Location } from './model';

function address(location: Location): string {
  return [
    location.addressLine2,
    location.addressLine1,
    location.city,
    `${location.province} ${location.postalCode}`,
  ]
    .filter(Boolean)
    .join(', ');
}

export function LocationsTab({ clientId }: { clientId: string }) {
  const path = `/clients/${clientId}/locations`;
  const locations = useRecord<Location[]>(path);

  return (
    <>
      <Can need={Permission.clients.locations.create}>
        <div>
          <FormDialog
            title="Add location"
            trigger={<Button variant="outline">Add location</Button>}
            schema={locationSchema}
            fields={locationFields}
            initial={locationValues()}
            write={(values) => ({ method: 'POST', path, body: locationBody(values) })}
            done="Location added"
          />
        </div>
      </Can>
      <Loaded query={locations}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No service locations recorded" />
          ) : (
            <DataTable
              caption="Locations"
              rows={items}
              rowKey={(location) => location.id}
              columns={[
                {
                  header: 'Label',
                  cell: (location) => `${location.label}${location.isPrimary ? ' (primary)' : ''}`,
                },
                { header: 'Address', cell: address },
                { header: 'Access', cell: (location) => location.accessNotes ?? '—' },
                {
                  header: 'Actions',
                  cell: (location) => (
                    <Can need={Permission.clients.locations.update}>
                      <FormDialog
                        title="Edit location"
                        trigger={
                          <Button
                            variant="outline"
                            size="small"
                            aria-label={`Edit ${location.label}`}
                          >
                            Edit
                          </Button>
                        }
                        schema={locationSchema}
                        fields={locationFields}
                        initial={locationValues(location)}
                        write={(values) => ({
                          method: 'PATCH',
                          path: `${path}/${location.id}`,
                          body: { ...locationBody(values), version: location.version },
                        })}
                        done="Location saved"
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
