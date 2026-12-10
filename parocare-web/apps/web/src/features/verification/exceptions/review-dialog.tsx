'use client';

import { Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  Details,
  Dialog,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from '@parocare/ui';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useWrite, type Data } from '../../records/api';
import { addDays, dayLabel, timeRange } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';
import { ACTIONS, type Detail } from './model';

type Evidence = Data<'/api/v1/schedule/visits/{id}/evidence'>;

const toMinute = (time: string) => {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return hour * 60 + minute;
};

function Form({ detail, close }: { detail: Detail; close: () => void }) {
  const evidence = useRecord<Evidence>(`/schedule/visits/${detail.visit.id}/evidence`);
  const canCorrect = useCan(Permission.verification.clock.correct);
  const write = useWrite();
  const { visit } = detail;
  const clocked = (type: 'in' | 'out') =>
    evidence.data?.clock.find((item) => item.type === type)?.at;
  const both = Boolean(clocked('in') && clocked('out'));
  const actions = [
    ...(canCorrect ? [{ value: 'corrected', label: 'Record the actual times' }] : []),
    ...(both ? [{ value: 'accepted', label: 'Accept the clocked times' }] : []),
    ...(!clocked('in') ? [{ value: 'notWorked', label: 'Not worked' }] : []),
  ];
  const [action, setAction] = useState(actions[0]?.value ?? '');
  const recordedIn = clocked('in');
  const recordedOut = clocked('out');
  const startText =
    recordedIn ??
    `${visit.date} ${String(Math.floor(visit.startMinute / 60)).padStart(2, '0')}:${String(visit.startMinute % 60).padStart(2, '0')}`;
  const [startDate, setStartDate] = useState(startText.slice(0, 10));
  const [start, setStart] = useState(startText.slice(11, 16));
  const endDefault = recordedOut;
  const [endDate, setEndDate] = useState(
    endDefault?.slice(0, 10) ?? (visit.endMinute > 1440 ? addDays(visit.date, 1) : visit.date),
  );
  const [end, setEnd] = useState(endDefault?.slice(11, 16) ?? '');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    if (!reason.trim()) {
      setProblem('Give a reason');
      return;
    }
    const effectiveStartDate = recordedIn ? recordedIn.slice(0, 10) : startDate;
    const effectiveStart = recordedIn ? recordedIn.slice(11, 16) : start;
    if (action === 'corrected' && (!effectiveStart || !end)) {
      setProblem('Enter both times');
      return;
    }
    setProblem(null);
    try {
      await write.mutateAsync({
        method: 'POST',
        path: `/verification/visits/${visit.id}/review`,
        body:
          action === 'corrected'
            ? {
                action,
                reason,
                start: { date: effectiveStartDate, minute: toMinute(effectiveStart) },
                end: { date: endDate, minute: toMinute(end) },
                version: visit.version,
              }
            : { action, reason, version: visit.version },
      });
      toast.success('Decision recorded');
      close();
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
      <Details
        items={[
          ['Scheduled', `${dayLabel(visit.date)} · ${timeRange(visit)}`],
          ['Clocked in', clocked('in') ?? 'No clock-in'],
          ['Clocked out', clocked('out') ?? 'No clock-out'],
          ['Issues', detail.outcome.exceptions.map((item) => item.message).join('. ')],
        ]}
      />
      {actions.length === 0 ? (
        <Alert>You may not record a decision for this visit.</Alert>
      ) : (
        <>
          <SelectField
            label="Decision"
            value={action}
            onChange={(event) => setAction(event.target.value)}
            options={actions}
          />
          {action === 'corrected' ? (
            <div className="flex flex-col gap-3">
              {recordedIn ? (
                <div className="flex items-center justify-between rounded-md border bg-muted p-3">
                  <div>
                    <p className="text-sm font-medium">Actual start</p>
                    <p className="text-sm tabular-nums">{recordedIn}</p>
                    <p className="text-xs text-muted-foreground">
                      Recorded from caregiver phone; locked.
                    </p>
                  </div>
                  <StatusBadge tone="success">Verified</StatusBadge>
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Start time</span>
                    <StatusBadge tone="warning">Corrected</StatusBadge>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextField
                      label="Start date"
                      type="date"
                      value={startDate}
                      onChange={(event) => setStartDate(event.target.value)}
                    />
                    <TextField
                      label="Actual start"
                      type="time"
                      value={start}
                      onChange={(event) => setStart(event.target.value)}
                    />
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2 rounded-md border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">End time</span>
                  <StatusBadge
                    tone={
                      recordedOut &&
                      endDate === recordedOut.slice(0, 10) &&
                      end === recordedOut.slice(11, 16)
                        ? 'success'
                        : 'warning'
                    }
                  >
                    {recordedOut &&
                    endDate === recordedOut.slice(0, 10) &&
                    end === recordedOut.slice(11, 16)
                      ? 'Verified'
                      : 'Corrected'}
                  </StatusBadge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    label="End date"
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                  />
                  <TextField
                    label="Actual end"
                    type="time"
                    value={end}
                    onChange={(event) => setEnd(event.target.value)}
                  />
                </div>
              </div>
            </div>
          ) : null}
          <TextAreaField
            label="Reason (required)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="text-muted-foreground">
            The original clock times stay in the history. This decision is added beside them.
          </p>
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        {actions.length > 0 ? (
          <Button type="submit" loading={write.isPending}>
            Save decision
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function History({ detail }: { detail: Detail }) {
  if (detail.history.length === 0) {
    return null;
  }
  return (
    <section aria-label="Earlier decisions" className="flex flex-col gap-1">
      <p className="font-medium">Earlier decisions</p>
      <ul className="flex flex-col gap-1">
        {detail.history.map((item) => (
          <li key={`${item.at}${item.reason}`} className="rounded-md border p-2">
            {ACTIONS[item.action]}
            {item.actualStart ? `: ${item.actualStart} to ${item.actualEnd ?? ''}` : ''} ·{' '}
            {item.reason} <span className="text-muted-foreground">({item.at})</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReviewDialog({ visitId, label }: { visitId: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title="Review visit"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="small" aria-label={`Review ${label}`}>
          Review
        </Button>
      }
    >
      {open ? <Body visitId={visitId} close={() => setOpen(false)} /> : null}
    </Dialog>
  );
}

function Body({ visitId, close }: { visitId: string; close: () => void }) {
  const detail = useRecord<Detail>(`/verification/visits/${visitId}`);
  return (
    <Loaded query={detail}>
      {(data) => (
        <>
          <Form key={data.visit.version + data.history.length} detail={data} close={close} />
          <History detail={data} />
        </>
      )}
    </Loaded>
  );
}
