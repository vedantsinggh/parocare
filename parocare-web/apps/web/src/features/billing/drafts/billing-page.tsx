'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  DataTable,
  EmptyState,
  NoAccessState,
  PageHeader,
  StatusBadge,
  Tabs,
  type Tab,
} from '@parocare/ui';
import Link from 'next/link';

import { useRecord } from '../../records/api';
import { hoursText } from '../../records/clock-text';
import { moneyText } from '../../records/money';
import { Loaded } from '../../records/query-state';
import { formatDate } from '../../records/values';
import { AgreementsTable } from '../agreements/agreements-table';
import { CreateDraft } from './create-draft';
import { STATUSES, draftNumber, type Draft } from './model';

function Drafts() {
  const drafts = useRecord<Draft[]>('/billing/drafts');
  return (
    <>
      <Can need={Permission.billing.drafts.create}>
        <div>
          <CreateDraft />
        </div>
      </Can>
      <Loaded query={drafts}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title="No invoice drafts yet" />
          ) : (
            <DataTable
              caption="Invoice drafts"
              rows={rows}
              rowKey={(row) => row.id}
              columns={[
                {
                  header: 'Draft',
                  cell: (row) => (
                    <Link href={`/billing/drafts/${row.id}`} className="text-primary underline">
                      {draftNumber(row)}
                    </Link>
                  ),
                },
                { header: 'Client', cell: (row) => row.clientName },
                {
                  header: 'Dates',
                  cell: (row) => `${formatDate(row.startsOn)} to ${formatDate(row.endsOn)}`,
                },
                { header: 'Hours', numeric: true, cell: (row) => hoursText(row.billableMinutes) },
                { header: 'Total', numeric: true, cell: (row) => moneyText(row.totalCents) },
                {
                  header: 'Status',
                  cell: (row) => (
                    <StatusBadge tone={STATUSES[row.status].tone}>
                      {STATUSES[row.status].label}
                    </StatusBadge>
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

export function BillingPage() {
  const canDrafts = useCan(Permission.billing.drafts.read);
  const canAgreements = useCan(Permission.billing.agreements.read);
  const tabs: Array<Tab | false> = [
    canDrafts && { value: 'drafts', label: 'Invoice drafts', content: <Drafts /> },
    canAgreements && { value: 'agreements', label: 'Agreements', content: <AgreementsTable /> },
  ];
  const shown = tabs.filter((tab) => tab !== false);
  return (
    <>
      <PageHeader
        title="Billing"
        description="Invoice drafts for your clients, based on checked visits and each client’s agreement. Parocare doesn’t send invoices or take payments."
      />
      {shown.length > 0 ? <Tabs label="Billing" tabs={shown} /> : <NoAccessState />}
    </>
  );
}
