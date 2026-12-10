'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  DataTable,
  Details,
  EmptyState,
  NoAccessState,
  PageHeader,
  StatusBadge,
} from '@parocare/ui';
import Link from 'next/link';
import { toast } from 'sonner';

import { useRecord, useWrite } from '../../records/api';
import { hoursText } from '../../records/clock-text';
import { moneyText } from '../../records/money';
import { Loaded } from '../../records/query-state';
import { formatDate } from '../../records/values';
import { STATUSES, type PeriodDetail } from './model';

type Row = PeriodDetail['rows'][number];

function Actions({ period, unresolved }: { period: PeriodDetail; unresolved: number }) {
  const write = useWrite();
  const span = { startsOn: period.startsOn, endsOn: period.endsOn };
  const act = async (step: 'submit' | 'approve' | 'reopen', done: string) => {
    try {
      await write.mutateAsync({
        method: 'POST',
        path: `/timesheets/${step}`,
        body: step === 'submit' ? span : { ...span, version: period.version },
      });
      toast.success(done);
    } catch {
      // Shown below.
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {write.error ? <Alert>{write.error.message}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        {period.status === 'open' ? (
          <Can need={Permission.timesheets.periods.submit}>
            <Button
              loading={write.isPending}
              disabled={unresolved > 0}
              onClick={() => void act('submit', 'Period submitted')}
            >
              Submit period
            </Button>
          </Can>
        ) : null}
        {period.status === 'submitted' ? (
          <Can need={Permission.timesheets.periods.approve}>
            <Button
              loading={write.isPending}
              onClick={() => void act('approve', 'Period approved')}
            >
              Approve
            </Button>
            <Button
              variant="outline"
              loading={write.isPending}
              onClick={() => void act('reopen', 'Period reopened')}
            >
              Reopen
            </Button>
          </Can>
        ) : null}
      </div>
    </div>
  );
}

function Body({ startsOn, endsOn }: { startsOn: string; endsOn: string }) {
  const detail = useRecord<PeriodDetail>(
    `/timesheets/period?startsOn=${startsOn}&endsOn=${endsOn}`,
  );
  const canPay = useCan(Permission.timesheets.payables.read);
  return (
    <Loaded query={detail}>
      {(period) => {
        const sum = (pick: (row: Row) => number) =>
          period.rows.reduce((total, row) => total + pick(row), 0);
        const unresolved = sum((row) => row.needsReview + row.pending);
        return (
          <>
            <PageHeader
              title={`${formatDate(period.startsOn)} to ${formatDate(period.endsOn)}`}
              action={<Actions period={period} unresolved={unresolved} />}
            />
            <div>
              <StatusBadge tone={STATUSES[period.status].tone}>
                {STATUSES[period.status].label}
              </StatusBadge>
            </div>
            {unresolved > 0 && period.status === 'open' ? (
              <Alert>
                {unresolved} visit{unresolved === 1 ? '' : 's'} still need a decision or completion
                on the{' '}
                <Link href="/visits" className="underline">
                  Visits page
                </Link>{' '}
                before this period can be submitted.
              </Alert>
            ) : null}
            <Details
              items={[
                ['Employee hours', hoursText(sum((row) => row.employeePayableMinutes))],
                ['Contractor hours', hoursText(sum((row) => row.contractorPayableMinutes))],
                ['Submitted', period.submittedAt ?? '—'],
                ['Approved', period.approvedAt ?? '—'],
              ]}
            />
            {period.rows.length === 0 ? (
              <EmptyState title="No visits in this period" />
            ) : (
              <DataTable
                caption="Hours per caregiver"
                rows={period.rows}
                rowKey={(row) => row.caregiverId}
                columns={[
                  { header: 'Caregiver', cell: (row) => row.name },
                  {
                    header: 'Engagement',
                    cell: (row) =>
                      row.engagement === 'contractor'
                        ? 'Contractor'
                        : row.engagement === 'employee'
                          ? 'Employee'
                          : '—',
                  },
                  { header: 'Visits', numeric: true, cell: (row) => row.visits },
                  {
                    header: 'Scheduled',
                    numeric: true,
                    cell: (row) => hoursText(row.scheduledMinutes),
                  },
                  { header: 'Worked', numeric: true, cell: (row) => hoursText(row.actualMinutes) },
                  {
                    header: 'Employee payable',
                    numeric: true,
                    cell: (row) => hoursText(row.employeePayableMinutes),
                  },
                  {
                    header: 'Contractor payable',
                    numeric: true,
                    cell: (row) => hoursText(row.contractorPayableMinutes),
                  },
                  ...(canPay
                    ? [
                        {
                          header: 'Rate',
                          numeric: true,
                          cell: (row: Row) =>
                            row.payRateCents === null
                              ? 'Not set'
                              : `${moneyText(row.payRateCents)}/h`,
                        },
                        {
                          header: 'Pay',
                          numeric: true,
                          cell: (row: Row) => moneyText(row.payCents),
                        },
                      ]
                    : []),
                ]}
              />
            )}
            <p className="text-muted-foreground">
              Employee and contractor hours are shown separately. Parocare doesn’t run payroll, so
              send these figures to your payroll provider.
            </p>
          </>
        );
      }}
    </Loaded>
  );
}

export function PeriodPage({ span }: { span: string }) {
  const canRead = useCan(Permission.timesheets.periods.read);
  const [startsOn = '', endsOn = ''] = span.split('_');
  return (
    <>
      <Link href="/timesheets" className="text-primary underline">
        Back to timesheets
      </Link>
      {canRead ? <Body startsOn={startsOn} endsOn={endsOn} /> : <NoAccessState />}
    </>
  );
}
