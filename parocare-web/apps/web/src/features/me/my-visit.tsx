'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Alert, Button, Details, NoAccessState, PageHeader, StatusBadge } from '@parocare/ui';
import Link from 'next/link';
import { toast } from 'sonner';
import { z } from 'zod';

import { useRecord, useWrite, type Data } from '../records/api';
import { dayLabel, timeRange } from '../records/clock-text';
import { FormDialog } from '../records/form-dialog';
import { Loaded } from '../records/query-state';
import { required } from '../records/values';
import { VISIT_STATUS } from './my-schedule';

type Visit = Data<'/api/v1/me/visits/{id}'>;

const noteSchema = z.object({ body: required('a note', 5000) });

function Detail({ id }: { id: string }) {
  const path = `/me/visits/${id}`;
  const visit = useRecord<Visit>(path);
  const write = useWrite();
  const canClock = useCan(Permission.selfService.visits.clock);
  const canNote = useCan(Permission.selfService.notes.create);
  const press = async (action: 'clock-in' | 'clock-out') => {
    try {
      await write.mutateAsync({ method: 'POST', path: `${path}/${action}` });
      toast.success(action === 'clock-in' ? 'Clocked in' : 'Clocked out');
    } catch {
      // Shown below. Pressing again is safe.
    }
  };
  return (
    <Loaded query={visit}>
      {(data) => {
        const at = (type: 'in' | 'out') => data.clock.find((item) => item.type === type)?.at;
        return (
          <>
            <PageHeader
              title={data.clientName}
              description={`${dayLabel(data.date)} · ${timeRange(data)}`}
            />
            <div>
              <StatusBadge tone={VISIT_STATUS[data.status].tone}>
                {VISIT_STATUS[data.status].label}
              </StatusBadge>
            </div>
            {write.error ? <Alert>{write.error.message}</Alert> : null}
            {canClock ? (
              <div className="flex flex-col gap-3">
                {at('in') ? <p>Clocked in: {at('in')}</p> : null}
                {at('out') ? <p>Clocked out: {at('out')}</p> : null}
                {data.canClockIn ? (
                  <Button
                    className="h-14 text-base"
                    loading={write.isPending}
                    onClick={() => void press('clock-in')}
                  >
                    Clock in
                  </Button>
                ) : null}
                {data.canClockOut ? (
                  <Button
                    className="h-14 text-base"
                    loading={write.isPending}
                    onClick={() => void press('clock-out')}
                  >
                    Clock out
                  </Button>
                ) : null}
                {data.status === 'scheduled' && !data.canClockIn ? (
                  <p className="text-muted-foreground">
                    You can clock in on the day of the visit, until it ends.
                  </p>
                ) : null}
              </div>
            ) : null}
            <Details
              items={[
                ['Address', data.address],
                ['Getting in', data.accessNotes],
                ['Service', data.service],
                ['Instructions', data.instructions],
              ]}
            />
            <section aria-labelledby="notes" className="flex flex-col gap-2">
              <h2 id="notes" className="text-base font-semibold">
                Notes
              </h2>
              {data.notes.map((note) => (
                <div key={note.id} className="rounded-md border bg-card p-3">
                  <p className="whitespace-pre-wrap break-words">{note.body}</p>
                  <p className="text-xs text-muted-foreground">{note.at}</p>
                </div>
              ))}
              {canNote ? (
                <div>
                  <FormDialog
                    title="Add note"
                    trigger={<Button variant="outline">Add note</Button>}
                    schema={noteSchema}
                    initial={{ body: '' }}
                    fields={[{ name: 'body', label: 'Note', type: 'textarea' }]}
                    write={(body) => ({ method: 'POST', path: `${path}/notes`, body })}
                    done="Note added"
                  />
                </div>
              ) : null}
            </section>
          </>
        );
      }}
    </Loaded>
  );
}

export function MyVisit({ id }: { id: string }) {
  const canRead = useCan(Permission.selfService.schedule.read);
  return (
    <>
      <Link href="/my/schedule" className="text-primary underline">
        Back to my schedule
      </Link>
      {canRead ? <Detail id={id} /> : <NoAccessState />}
    </>
  );
}
