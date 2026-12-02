'use client';

import { Alert, Button, Dialog } from '@parocare/ui';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useWrite } from '../../records/api';
import { dayLabel } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';
import type { Summary } from './model';

function Body({ date, close }: { date: string; close: () => void }) {
  const summary = useRecord<Summary>(`/schedule/publication?date=${date}`);
  const publish = useWrite();
  return (
    <Loaded query={summary}>
      {(data) => (
        <div className="flex flex-col gap-3">
          {publish.error ? <Alert>{publish.error.message}</Alert> : null}
          <ul className="list-disc pl-5">
            <li>
              {data.ready} assigned {data.ready === 1 ? 'visit' : 'visits'} ready
            </li>
            <li>
              {data.open} open {data.open === 1 ? 'shift remains' : 'shifts remain'} in Coverage.
              Publishing does not cover them.
            </li>
            <li>{data.caregivers} caregivers will be notified</li>
            <li>{data.alreadyPublished} already published</li>
            <li>{data.conflicts.length} conflicts remaining</li>
          </ul>
          {data.unreachable.length > 0 ? (
            <Alert>No sign-in account, so please phone: {data.unreachable.join(', ')}</Alert>
          ) : null}
          {data.conflicts.length > 0 ? (
            <section aria-label="Conflicts" className="rounded-md border bg-muted p-3">
              <p className="font-medium">Resolve these before publishing</p>
              <ul>
                {data.conflicts.map((conflict) => (
                  <li key={conflict.visitId}>
                    {dayLabel(conflict.date)}, {conflict.clientName}: {conflict.message}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>
              Keep drafting
            </Button>
            <Button
              loading={publish.isPending}
              disabled={data.conflicts.length > 0}
              onClick={async () => {
                try {
                  await publish.mutateAsync({
                    method: 'POST',
                    path: '/schedule/publication',
                    body: { date },
                  });
                  toast.success('Week published');
                  close();
                } catch {
                  // Shown above.
                }
              }}
            >
              Publish and notify
            </Button>
          </div>
        </div>
      )}
    </Loaded>
  );
}

export function PublishDialog({ date }: { date: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title="Publish week"
      description="Caregivers are notified by email and in the app."
      open={open}
      onOpenChange={setOpen}
      trigger={<Button>Publish week</Button>}
    >
      <Body date={date} close={() => setOpen(false)} />
    </Dialog>
  );
}
