'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Button,
  DataTable,
  EmptyState,
  NoAccessState,
  PageHeader,
  Pagination,
  StatusBadge,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';

import { useRecordPage } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { SearchBar } from '../../records/search-bar';
import { profileBody, profileFields, profileShape, profileValues } from './forms';
import { STATUSES, statusOptions, type ClientSummary } from './model';

const newClient = z.object({ ...profileShape, status: z.enum(['inquiry', 'active']) });

function NewClient() {
  return (
    <FormDialog
      title="New client"
      trigger={<Button>New client</Button>}
      schema={newClient}
      initial={{ ...profileValues(), status: 'inquiry' }}
      fields={[
        ...profileFields,
        {
          name: 'status',
          label: 'Starting status',
          type: 'select',
          options: [
            { value: 'inquiry', label: 'Inquiry' },
            { value: 'active', label: 'Active' },
          ],
        },
      ]}
      write={(values) => ({
        method: 'POST',
        path: '/clients',
        body: { ...profileBody(values), status: values.status },
      })}
      done="Client added"
      submit="Add client"
    />
  );
}

function Clients() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const clients = useRecordPage<ClientSummary>('/clients', {
    page,
    pageSize: 20,
    direction: 'asc',
    q: search,
    status,
  });

  return (
    <>
      <SearchBar
        label="Search clients"
        status={status}
        statuses={statusOptions}
        onSearch={(text) => {
          setSearch(text);
          setPage(1);
        }}
        onStatus={(next) => {
          setStatus(next);
          setPage(1);
        }}
      />
      <Loaded query={clients}>
        {({ items, pagination }) => (
          <>
            {items.length === 0 ? (
              <EmptyState title="No clients found" />
            ) : (
              <DataTable
                caption="Clients"
                rows={items}
                rowKey={(client) => client.id}
                columns={[
                  {
                    header: 'Client',
                    cell: (client) => (
                      <Link
                        href={`/clients/${client.id}`}
                        className="font-medium text-primary underline"
                      >
                        {client.name}
                      </Link>
                    ),
                  },
                  {
                    header: 'Status',
                    cell: (client) => (
                      <StatusBadge tone={STATUSES[client.status].tone}>
                        {STATUSES[client.status].label}
                      </StatusBadge>
                    ),
                  },
                  { header: 'Primary contact', cell: (client) => client.primaryContact ?? '—' },
                  { header: 'Locations', numeric: true, cell: (client) => client.locationCount },
                ]}
              />
            )}
            <Pagination {...pagination} onPageChange={setPage} />
          </>
        )}
      </Loaded>
    </>
  );
}

export function ClientList() {
  const canRead = useCan(Permission.clients.records.read);
  return (
    <>
      <PageHeader
        title="Clients"
        description="Records, contacts, care requirements and locations"
        action={
          <Can need={Permission.clients.records.create}>
            <NewClient />
          </Can>
        }
      />
      {canRead ? <Clients /> : <NoAccessState />}
    </>
  );
}
