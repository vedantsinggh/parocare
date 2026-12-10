'use client';

import { Permission, useCan, useCanAll } from '@parocare/permissions';
import { useSessionStore } from '@parocare/auth';
import { Button, DataTable, EmptyState, LoadingState, PageHeader, Pagination, Tabs } from '@parocare/ui';
import { useState } from 'react';

import { useRecord, useRecordPage } from '../../records/api';
import { getSupportSessionHeaders } from '@/features/support/access-state';

type ReportItem = Record<string, unknown>;

const REPORTS = [
  { key: 'visit-counts', label: 'Visit counts' },
  { key: 'approved-work-hours', label: 'Approved work hours' },
  { key: 'continuity', label: 'Continuity' },
  { key: 'replacement-activity', label: 'Replacement activity' },
  { key: 'credential-status', label: 'Credential status' },
  { key: 'timesheets-drafts', label: 'Timesheets & drafts' },
] as const;

export function ExportButton({ report }: { report: string }) {
  const canExport = useCan(Permission.reporting.exports.create);
  const token = useSessionStore((state) => state.token);
  const [exportError, setExportError] = useState<string | null>(null);
  if (!canExport) return null;
  return (
    <>
      <Button
        variant="outline"
        onClick={async () => {
          setExportError(null);
          try {
            const response = await fetch(
              `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000'}${`/api/v1/reporting/reports/${report}/export`}`,
              {
                headers: {
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                  ...getSupportSessionHeaders(),
                },
                credentials: 'include',
              },
            );
            if (!response.ok) throw new Error('Could not export the report');
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `${report}.csv`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (error) {
            setExportError(error instanceof Error ? error.message : 'Could not export the report');
          }
        }}
      >
        Export CSV
      </Button>
      {exportError ? <p role="alert" className="mt-2 text-sm text-destructive">{exportError}</p> : null}
    </>
  );
}

function Report({ report }: { report: string }) {
  const [page, setPage] = useState(1);
  const paged = useRecordPage<ReportItem>(
    `/reporting/reports/${report}`,
    { page, pageSize: 25 },
    report !== 'continuity',
  );
  const continuity = useRecord<{
    items: ReportItem[];
    pagination: { page: number; pageSize: number; totalItems: number };
    methodology: string;
    version: string;
  }>(
    `/reporting/reports/continuity?page=${page}&pageSize=25`,
    report === 'continuity',
  );
  const query = report === 'continuity' ? continuity : paged;
  if (query.error) return <EmptyState title="Could not load report" message={query.error.message} />;
  if (!query.data) return <LoadingState />;
  const data = query.data.items;
  if (data.length === 0) return <EmptyState title="No report rows" message="No data matches this report." />;

  const first = data[0] ?? {};
  const columns = Object.keys(first)
    .filter((key) => typeof first[key] !== 'object')
    .slice(0, 8)
    .map((key) => ({
      header: key.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (value) => value.toUpperCase()),
      cell: (row: ReportItem) => {
        const value = row[key];
        return typeof value === 'number'
          ? String(value)
          : typeof value === 'boolean'
            ? value ? 'Yes' : 'No'
            : value == null
              ? '—'
              : String(value);
      },
    }));
  return (
    <>
      {report === 'continuity' && continuity.data ? (
        <p className="mb-3 text-sm text-muted-foreground">
          Provisional methodology: {continuity.data.methodology} {continuity.data.version}
        </p>
      ) : null}
      <DataTable caption={report} rows={data} rowKey={(row: ReportItem) => String(row.id ?? row.clientId ?? row.status ?? JSON.stringify(row))} columns={columns} />
      <Pagination {...query.data.pagination} onPageChange={setPage} />
    </>
  );
}

export function ReportsPage() {
  const canRead = useCan(Permission.reporting.dashboard.read);
  const canVisitCounts = useCanAll([Permission.scheduling.visits.read]);
  const canApprovedWorkHours = useCanAll([
    Permission.timesheets.periods.read,
    Permission.timesheets.payables.read,
  ]);
  const canContinuity = useCanAll([
    Permission.scheduling.visits.read,
    Permission.caregivers.profiles.read,
    Permission.clients.records.read,
  ]);
  const canReplacementActivity = useCanAll([
    Permission.coverage.callOffs.read,
    Permission.coverage.offers.read,
  ]);
  const canCredentialStatus = useCanAll([Permission.caregivers.credentials.read]);
  const canTimesheetsDrafts = useCanAll([
    Permission.timesheets.periods.read,
    Permission.billing.drafts.read,
  ]);
  if (!canRead) return <><PageHeader title="Reports" description="Predefined agency reports" /><EmptyState title="No report access" message="Ask an owner or admin for reporting access." /></>;
  const accessibleReports = REPORTS.filter((report) => {
    switch (report.key) {
      case 'visit-counts':
        return canVisitCounts;
      case 'approved-work-hours':
        return canApprovedWorkHours;
      case 'continuity':
        return canContinuity;
      case 'replacement-activity':
        return canReplacementActivity;
      case 'credential-status':
        return canCredentialStatus;
      case 'timesheets-drafts':
        return canTimesheetsDrafts;
    }
  });
  return (
    <>
      <PageHeader title="Reports" description="Six fixed operational reports" />
      {accessibleReports.length === 0 ? (
        <EmptyState
          title="No reports available"
          message="Your account does not have the source permissions needed to view any reports."
        />
      ) : (
        <Tabs
          label="Report"
          tabs={accessibleReports.map((report) => ({
            value: report.key,
            label: report.label,
            content: (
              <>
                <div className="mb-4 flex justify-end"><ExportButton report={report.key} /></div>
                <Report report={report.key} />
              </>
            ),
          }))}
        />
      )}
    </>
  );
}
