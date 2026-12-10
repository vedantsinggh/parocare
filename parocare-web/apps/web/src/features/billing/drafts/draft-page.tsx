'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  DataTable,
  Details,
  Dialog,
  NoAccessState,
  PageHeader,
  StatusBadge,
  TextAreaField,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useWrite } from '../../records/api';
import { dayLabel, hoursText } from '../../records/clock-text';
import { moneyText } from '../../records/money';
import { Loaded } from '../../records/query-state';
import { formatDate } from '../../records/values';
import { STATUSES, draftNumber, type DraftDetail } from './model';

function VoidDialog({ draft }: { draft: DraftDetail }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const write = useWrite();
  async function save() {
    try {
      await write.mutateAsync({
        method: 'POST',
        path: `/billing/drafts/${draft.id}/void`,
        body: { reason, version: draft.version },
      });
      toast.success('Draft voided');
      setOpen(false);
    } catch {
      // Shown below.
    }
  }
  return (
    <Dialog
      title={`Void ${draftNumber(draft)}`}
      description="Its visits can then go on a new draft. This one stays on record, marked void."
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="outline">Void</Button>}
    >
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {write.error ? <Alert>{write.error.message}</Alert> : null}
        <TextAreaField
          label="Reason (required)"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="destructive"
            loading={write.isPending}
            disabled={!reason.trim()}
          >
            Void draft
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Actions({ draft }: { draft: DraftDetail }) {
  const write = useWrite();
  if (draft.status === 'void') {
    return null;
  }
  return (
    <Can need={Permission.billing.drafts.update}>
      <div className="flex flex-col gap-2">
        {write.error ? <Alert>{write.error.message}</Alert> : null}
        <div className="flex gap-2">
          {draft.status === 'draft' ? (
            <Button
              loading={write.isPending}
              onClick={() =>
                void write
                  .mutateAsync({
                    method: 'POST',
                    path: `/billing/drafts/${draft.id}/ready`,
                    body: { version: draft.version },
                  })
                  .then(() => toast.success('Marked ready'))
                  .catch(() => undefined)
              }
            >
              Mark ready
            </Button>
          ) : null}
          <VoidDialog draft={draft} />
        </div>
      </div>
    </Can>
  );
}

function Body({ id }: { id: string }) {
  const draft = useRecord<DraftDetail>(`/billing/drafts/${id}`);
  return (
    <Loaded query={draft}>
      {(record) => (
        <>
          <PageHeader
            title={`${draftNumber(record)} · ${record.clientName}`}
            action={<Actions draft={record} />}
          />
          <div>
            <StatusBadge tone={STATUSES[record.status].tone}>
              {STATUSES[record.status].label}
            </StatusBadge>
          </div>
          <Details
            items={[
              ['Dates', `${formatDate(record.startsOn)} to ${formatDate(record.endsOn)}`],
              ['Billable hours', hoursText(record.billableMinutes)],
              ['Subtotal', moneyText(record.subtotalCents)],
              ['Tax', moneyText(record.taxCents)],
              ['Total', moneyText(record.totalCents)],
              ...(record.voidReason
                ? [['Void because', record.voidReason] as [string, string]]
                : []),
            ]}
          />
          {record.subtotalCents === null ? (
            <Alert>No rate has been agreed yet, so this draft shows hours only.</Alert>
          ) : null}
          <DataTable
            caption="Lines, one per visit"
            rows={record.lines}
            rowKey={(line) => line.id}
            columns={[
              { header: 'Visit', cell: (line) => dayLabel(line.date) },
              {
                header: 'Worked',
                numeric: true,
                cell: (line) => (line.actualMinutes === null ? '—' : `${line.actualMinutes} min`),
              },
              { header: 'Billed', numeric: true, cell: (line) => `${line.billedMinutes} min` },
              {
                header: 'Rate',
                numeric: true,
                cell: (line) => (line.rateCents === null ? '—' : `${moneyText(line.rateCents)}/h`),
              },
              { header: 'Amount', numeric: true, cell: (line) => moneyText(line.amountCents) },
            ]}
          />
        </>
      )}
    </Loaded>
  );
}

export function DraftPage({ id }: { id: string }) {
  const canRead = useCan(Permission.billing.drafts.read);
  return (
    <>
      <Link href="/billing" className="text-primary underline">
        Back to billing
      </Link>
      {canRead ? <Body id={id} /> : <NoAccessState />}
    </>
  );
}
