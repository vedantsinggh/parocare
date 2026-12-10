'use client';

import { Alert, Button, Dialog, LoadingState, SelectField, TextField } from '@parocare/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useRecordPage, useWrite } from '../../records/api';
import { addDays, dayLabel } from '../../records/clock-text';
import type { Client } from '../../clients/records/model';
import { draftNumber, type Created } from './model';

function Form({ close, lastDay }: { close: () => void; lastDay: string }) {
  const clients = useRecordPage<Client>('/clients', { pageSize: 100, direction: 'asc' });
  const write = useWrite();
  const router = useRouter();
  const [clientId, setClientId] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState(lastDay);
  const [problem, setProblem] = useState<string | null>(null);
  const options = (clients.data?.items ?? []).map((client) => ({
    value: client.id,
    label: client.name,
  }));

  async function save() {
    if (!clientId || !startsOn || !endsOn) {
      setProblem('Pick a client and both dates.');
      return;
    }
    setProblem(null);
    try {
      const created = (await write.mutateAsync({
        method: 'POST',
        path: '/billing/drafts',
        body: { clientId, startsOn, endsOn },
      })) as Created;
      const left = created.excluded.length;
      toast.success(
        `${draftNumber(created.draft)} drafted${left ? `; ${left} visit${left === 1 ? '' : 's'} left out` : ''}`,
      );
      close();
      router.push(`/billing/drafts/${created.draft.id}`);
    } catch {
      // Shown below.
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {problem ? <Alert>{problem}</Alert> : null}
      {write.error ? <Alert>{write.error.message}</Alert> : null}
      <SelectField
        label="Client"
        value={clientId}
        onChange={(event) => setClientId(event.target.value)}
        options={[
          { value: '', label: clients.isLoading ? 'Loading…' : 'Choose a client' },
          ...options,
        ]}
      />
      <TextField
        label="From"
        type="date"
        value={startsOn}
        onChange={(event) => setStartsOn(event.target.value)}
      />
      <TextField
        label="To"
        type="date"
        value={endsOn}
        onChange={(event) => setEndsOn(event.target.value)}
        {...(lastDay ? { hint: `${dayLabel(lastDay)} at the latest, since today isn’t over` } : {})}
      />
      <p className="text-muted-foreground">
        Includes visits that have been checked and aren’t on another draft yet, priced with the
        client’s agreement. Up to three months at a time.
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" loading={write.isPending}>
          Create draft
        </Button>
      </div>
    </form>
  );
}

/** Starts "To" at the agency's yesterday, the last day that can be billed. */
function Body({ close }: { close: () => void }) {
  const week = useRecord<{ today: string }>('/schedule/week');
  if (week.isLoading) {
    return <LoadingState />;
  }
  return <Form close={close} lastDay={week.data ? addDays(week.data.today, -1) : ''} />;
}

export function CreateDraft() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title="New invoice draft"
      open={open}
      onOpenChange={setOpen}
      trigger={<Button>New draft</Button>}
    >
      {open ? <Body close={() => setOpen(false)} /> : null}
    </Dialog>
  );
}
