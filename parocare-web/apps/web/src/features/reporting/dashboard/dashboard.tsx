'use client';

import { Permission, useCan } from '@parocare/permissions';
import { EmptyState, LoadingState, PageHeader, ErrorState } from '@parocare/ui';
import Link from 'next/link';

import { useRecord } from '../../records/api';

type Dashboard = {
  visitsRequiringVerification: number | null;
  uncoveredVisits: number | null;
  credentialExceptions: number | null;
  timesheetsAwaitingAction: number | null;
  openIncidents: number | null;
  invoiceDrafts: number | null;
};

export function ReportingDashboard() {
  const canRead = useCan(Permission.reporting.dashboard.read);
  const query = useRecord<Dashboard>('/reporting/dashboard', canRead);
  if (!canRead) return <EmptyState title="No dashboard access" message="Ask an owner or admin for reporting access." />;
  if (!query.data && query.error) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingState />;

  const cards = [
    { label: 'Visits requiring verification', value: query.data.visitsRequiringVerification, href: '/visits' },
    { label: 'Uncovered visits', value: query.data.uncoveredVisits, href: '/coverage' },
    { label: 'Credential exceptions', value: query.data.credentialExceptions, href: '/reports' },
    { label: 'Timesheets awaiting action', value: query.data.timesheetsAwaitingAction, href: '/timesheets' },
    { label: 'Open incidents', value: query.data.openIncidents, href: '/incidents' },
    { label: 'Invoice drafts', value: query.data.invoiceDrafts, href: '/billing' },
  ];

  return (
    <>
      <PageHeader title="Operations home" description="What needs attention across the agency" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          if (card.value === null) return null;
          return (
            <Link key={card.label} href={card.href} className="rounded-xl border p-5 hover:bg-muted">
              <div className="text-3xl font-semibold">{card.value}</div>
              <div className="mt-1 text-sm text-muted-foreground">{card.label}</div>
            </Link>
          );
        })}
      </div>
      {cards.every((card) => card.value === null) ? (
        <EmptyState title="No permitted dashboard items" message="This account cannot read any dashboard source modules." />
      ) : null}
    </>
  );
}
