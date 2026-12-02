'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Alert, Button, CheckboxField, SelectField, TextField } from '@parocare/ui';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useWrite } from '../../records/api';
import { Loaded } from '../../records/query-state';
import type { Availability } from './model';
import { fromRows, toRows, WEEKDAYS } from './time';

/** Rows keep a key of their own so removing one does not move another's input. */
function keyed<T>(rows: readonly T[]) {
  return rows.map((row) => ({ ...row, key: crypto.randomUUID() }));
}

function Editor({ path, saved }: { path: string; saved: Availability }) {
  const canUpdate = useCan(Permission.caregivers.availability.update);
  const write = useWrite();
  const initial = toRows(saved);
  const [weekly, setWeekly] = useState(() => keyed(initial.weekly));
  const [exceptions, setExceptions] = useState(() => keyed(initial.exceptions));
  const [invalid, setInvalid] = useState(false);

  const change = <T extends { key: string }>(rows: T[], key: string, patch: Partial<T>) =>
    rows.map((row) => (row.key === key ? { ...row, ...patch } : row));

  async function save() {
    const body = fromRows(weekly, exceptions);
    setInvalid(!body);
    if (!body) {
      return;
    }
    try {
      await write.mutateAsync({
        method: 'PUT',
        path,
        body: { ...body, version: saved.version },
      });
      toast.success('Availability saved');
    } catch {
      // Shown below.
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {invalid ? <Alert>Complete every row, and end each one after it starts.</Alert> : null}
      {write.error ? <Alert>{write.error.message}</Alert> : null}
      <fieldset disabled={!canUpdate} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
        <legend className="px-1 font-semibold">Weekly pattern</legend>
        {weekly.length === 0 ? (
          <p className="text-muted-foreground">No weekly availability recorded</p>
        ) : null}
        {weekly.map((row, index) => (
          <div key={row.key} className="flex flex-wrap items-end gap-3">
            <SelectField
              label={`Day ${index + 1}`}
              value={row.weekday}
              options={WEEKDAYS.map((label, value) => ({ value: String(value), label }))}
              onChange={(event) =>
                setWeekly(change(weekly, row.key, { weekday: Number(event.target.value) }))
              }
            />
            <TextField
              label={`From ${index + 1}`}
              type="time"
              value={row.start}
              onChange={(event) =>
                setWeekly(change(weekly, row.key, { start: event.target.value }))
              }
            />
            <TextField
              label={`Until ${index + 1}`}
              type="time"
              value={row.end}
              onChange={(event) => setWeekly(change(weekly, row.key, { end: event.target.value }))}
            />
            <Button
              variant="ghost"
              size="small"
              aria-label={`Remove day ${index + 1}`}
              onClick={() => setWeekly(weekly.filter((item) => item.key !== row.key))}
            >
              Remove
            </Button>
          </div>
        ))}
        <div>
          <Button
            variant="outline"
            size="small"
            onClick={() =>
              setWeekly([...weekly, ...keyed([{ weekday: 1, start: '09:00', end: '17:00' }])])
            }
          >
            Add day
          </Button>
        </div>
      </fieldset>
      <fieldset disabled={!canUpdate} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
        <legend className="px-1 font-semibold">Dated exceptions</legend>
        {exceptions.length === 0 ? <p className="text-muted-foreground">None</p> : null}
        {exceptions.map((row, index) => (
          <div key={row.key} className="flex flex-wrap items-end gap-3">
            <TextField
              label={`Date ${index + 1}`}
              type="date"
              value={row.date}
              onChange={(event) =>
                setExceptions(change(exceptions, row.key, { date: event.target.value }))
              }
            />
            <TextField
              label={`Exception from ${index + 1}`}
              type="time"
              value={row.start}
              onChange={(event) =>
                setExceptions(change(exceptions, row.key, { start: event.target.value }))
              }
            />
            <TextField
              label={`Exception until ${index + 1}`}
              type="time"
              value={row.end}
              onChange={(event) =>
                setExceptions(change(exceptions, row.key, { end: event.target.value }))
              }
            />
            <CheckboxField
              label="Available"
              checked={row.available}
              onChange={(event) =>
                setExceptions(change(exceptions, row.key, { available: event.target.checked }))
              }
            />
            <Button
              variant="ghost"
              size="small"
              aria-label={`Remove exception ${index + 1}`}
              onClick={() => setExceptions(exceptions.filter((item) => item.key !== row.key))}
            >
              Remove
            </Button>
          </div>
        ))}
        <div>
          <Button
            variant="outline"
            size="small"
            onClick={() =>
              setExceptions([
                ...exceptions,
                ...keyed([{ date: '', start: '00:00', end: '00:00', available: false }]),
              ])
            }
          >
            Add exception
          </Button>
        </div>
      </fieldset>
      {canUpdate ? (
        <div>
          <Button type="submit" loading={write.isPending}>
            Save availability
          </Button>
        </div>
      ) : null}
    </form>
  );
}

export function AvailabilityTab({ caregiverId }: { caregiverId: string }) {
  const path = `/caregivers/${caregiverId}/availability`;
  const availability = useRecord<Availability>(path);
  return (
    <Loaded query={availability}>
      {(saved) => <Editor key={saved.version} path={path} saved={saved} />}
    </Loaded>
  );
}
