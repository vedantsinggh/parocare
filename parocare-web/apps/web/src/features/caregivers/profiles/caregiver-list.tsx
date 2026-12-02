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

import { useRecordPage } from '../../records/api';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { SearchBar } from '../../records/search-bar';
import { CredentialTypes } from './credential-types';
import { profileBody, profileFields, profileSchema, profileValues } from './forms';
import { credentialSummary, ENGAGEMENTS, hours, STATUSES, type CaregiverSummary } from './model';

function Caregivers() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const caregivers = useRecordPage<CaregiverSummary>('/caregivers', {
    page,
    pageSize: 20,
    direction: 'asc',
    q: search,
    status,
  });

  return (
    <>
      <SearchBar
        label="Search caregivers"
        status={status}
        statuses={Object.entries(STATUSES).map(([value, { label }]) => ({ value, label }))}
        onSearch={(text) => {
          setSearch(text);
          setPage(1);
        }}
        onStatus={(next) => {
          setStatus(next);
          setPage(1);
        }}
      />
      <Loaded query={caregivers}>
        {({ items, pagination }) => (
          <>
            {items.length === 0 ? (
              <EmptyState title="No caregivers found" />
            ) : (
              <DataTable
                caption="Caregivers"
                rows={items}
                rowKey={(item) => item.id}
                columns={[
                  {
                    header: 'Caregiver',
                    cell: (item) => (
                      <Link
                        href={`/caregivers/${item.id}`}
                        className="font-medium text-primary underline"
                      >
                        {item.name}
                      </Link>
                    ),
                  },
                  {
                    header: 'Engagement',
                    cell: (item) => (item.engagement ? ENGAGEMENTS[item.engagement] : 'None'),
                  },
                  {
                    header: 'Status',
                    cell: (item) => (
                      <StatusBadge tone={STATUSES[item.status].tone}>
                        {STATUSES[item.status].label}
                      </StatusBadge>
                    ),
                  },
                  {
                    header: 'Credentials',
                    cell: (item) => {
                      const badge = credentialSummary(item.credentials);
                      return badge ? (
                        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                      ) : (
                        '—'
                      );
                    },
                  },
                  {
                    header: 'Preferred hours',
                    numeric: true,
                    cell: (item) => hours(item.preferredWeeklyMinutes),
                  },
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

export function CaregiverList() {
  const canRead = useCan(Permission.caregivers.profiles.read);
  return (
    <>
      <PageHeader
        title="Caregivers"
        description="Profiles, engagements, credentials and availability"
        action={
          <Can need={Permission.caregivers.profiles.create}>
            <FormDialog
              title="New caregiver"
              trigger={<Button>New caregiver</Button>}
              schema={profileSchema}
              fields={profileFields}
              initial={profileValues()}
              write={(values) => ({
                method: 'POST',
                path: '/caregivers',
                body: profileBody(values),
              })}
              done="Caregiver added"
              submit="Add caregiver"
            />
          </Can>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Can need={Permission.caregivers.timeOff.read}>
          <Button asChild variant="outline">
            <Link href="/caregivers/time-off">Time-off requests</Link>
          </Button>
        </Can>
        <Can need={Permission.caregivers.credentials.read}>
          <CredentialTypes />
        </Can>
      </div>
      {canRead ? <Caregivers /> : <NoAccessState />}
    </>
  );
}
