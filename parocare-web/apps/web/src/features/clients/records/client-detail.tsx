'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Button,
  DataTable,
  Details,
  NoAccessState,
  PageHeader,
  StatusBadge,
  Tabs,
  type Tab,
} from '@parocare/ui';
import Link from 'next/link';

import { useRecord } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { formatDate } from '../../records/values';
import { AgreementsTable } from '../../billing/agreements/agreements-table';
import { ContactsTab } from './contacts-tab';
import { profileBody, profileFields, profileSchema, profileValues } from './forms';
import { LocationsTab } from './locations-tab';
import { STATUSES, type Client, type StatusChange } from './model';
import { RequirementsTab } from './requirements-tab';
import { VisitsTab } from './visits-tab';
import { StatusDialog } from './status-dialog';

function ProfileTab({ client }: { client: Client }) {
  return (
    <>
      <Details
        items={[
          ['Full name', client.name],
          ['Preferred name', client.preferredName],
          ['Date of birth', formatDate(client.dateOfBirth)],
          ['Service notes', client.serviceNotes],
        ]}
      />
      <Can need={Permission.clients.records.update}>
        <div>
          <FormDialog
            title="Edit profile"
            trigger={<Button variant="outline">Edit profile</Button>}
            schema={profileSchema}
            fields={profileFields}
            initial={profileValues(client)}
            write={(values) => ({
              method: 'PATCH',
              path: `/clients/${client.id}`,
              body: { ...profileBody(values), version: client.version },
            })}
            done="Profile saved"
          />
        </div>
      </Can>
    </>
  );
}

function HistoryTab({ clientId }: { clientId: string }) {
  const history = useRecord<StatusChange[]>(`/clients/${clientId}/status-history`);
  return (
    <Loaded query={history}>
      {(items) => (
        <DataTable
          caption="Status history"
          rows={items}
          rowKey={(item) => item.id}
          columns={[
            {
              header: 'Date',
              cell: (item) => new Date(item.changedAt).toLocaleDateString('en-CA'),
            },
            {
              header: 'From',
              cell: (item) => (item.fromStatus ? STATUSES[item.fromStatus].label : '—'),
            },
            { header: 'To', cell: (item) => STATUSES[item.toStatus].label },
            { header: 'Reason', cell: (item) => item.reason },
          ]}
        />
      )}
    </Loaded>
  );
}

function Detail({ id }: { id: string }) {
  const client = useRecord<Client>(`/clients/${id}`);
  const canContacts = useCan(Permission.clients.contacts.read);
  const canRequirements = useCan(Permission.clients.requirements.read);
  const canVisits = useCan(Permission.scheduling.visits.read);
  const canLocations = useCan(Permission.clients.locations.read);
  const canBilling = useCan(Permission.billing.agreements.read);

  return (
    <Loaded query={client}>
      {(record) => {
        const tabs: Array<Tab | false> = [
          { value: 'profile', label: 'Profile', content: <ProfileTab client={record} /> },
          canContacts && {
            value: 'contacts',
            label: 'Contacts',
            content: <ContactsTab clientId={id} />,
          },
          canRequirements && {
            value: 'requirements',
            label: 'Requirements',
            content: <RequirementsTab clientId={id} />,
          },
          canLocations && {
            value: 'locations',
            label: 'Locations',
            content: <LocationsTab clientId={id} />,
          },
          canVisits && { value: 'visits', label: 'Visits', content: <VisitsTab clientId={id} /> },
          canBilling && {
            value: 'billing',
            label: 'Billing',
            content: <AgreementsTable clientId={id} />,
          },
          { value: 'history', label: 'Status history', content: <HistoryTab clientId={id} /> },
        ];
        return (
          <>
            <PageHeader
              title={record.name}
              action={
                <Can need={Permission.clients.records.changeStatus}>
                  <StatusDialog client={record} />
                </Can>
              }
            />
            <div>
              <StatusBadge tone={STATUSES[record.status].tone}>
                {STATUSES[record.status].label}
              </StatusBadge>
            </div>
            <Tabs label="Client record" tabs={tabs.filter((tab) => tab !== false)} />
          </>
        );
      }}
    </Loaded>
  );
}

export function ClientDetail({ id }: { id: string }) {
  const canRead = useCan(Permission.clients.records.read);
  return (
    <>
      <Link href="/clients" className="text-primary underline">
        Back to clients
      </Link>
      {canRead ? <Detail id={id} /> : <NoAccessState />}
    </>
  );
}
