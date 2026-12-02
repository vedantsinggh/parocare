'use client';

import { ApiError } from '@parocare/api';
import { Permission, useCan } from '@parocare/permissions';
import { Alert, Button, CheckboxField, SelectField, TextAreaField, TextField } from '@parocare/ui';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { api } from '@/lib/api';

import { API, useRecord, useRecordPage, useWrite, type Data } from '../../records/api';
import { dayLabel, timeText, toMinutes } from '../../records/clock-text';
import { blankToNull } from '../../records/values';
import type { Check, Person, Visit } from './model';

type Client = Data<'/api/v1/clients'>[number];
type Location = Data<'/api/v1/clients/{id}/locations'>[number];
type Bulk = { changed?: number; leftOpen?: Array<{ date: string; reason: string }> };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type VisitDraft = {
  clientId: string;
  locationId: string;
  date: string;
  start: string;
  end: string;
  service: string;
  instructions: string;
  caregiverId: string;
};

export function draftOf(visit: Visit): VisitDraft {
  return {
    clientId: visit.clientId,
    locationId: visit.locationId,
    date: visit.date,
    start: timeText(visit.startMinute),
    end: timeText(visit.endMinute),
    service: visit.service ?? '',
    instructions: visit.instructions ?? '',
    caregiverId: visit.caregiverId ?? '',
  };
}

export function emptyDraft(date: string): VisitDraft {
  return {
    clientId: '',
    locationId: '',
    date,
    start: '09:00',
    end: '11:00',
    service: '',
    instructions: '',
    caregiverId: '',
  };
}

type VisitFormProps = {
  initial: VisitDraft;
  /** The visit being edited, or null for a new one. */
  visit: Visit | null;
  onDone: () => void;
};

export function VisitForm({ initial, visit, onDone }: VisitFormProps) {
  const [draft, setDraft] = useState(initial);
  const [repeat, setRepeat] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [endsOn, setEndsOn] = useState('');
  const [scope, setScope] = useState('this');
  const [override, setOverride] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  // One key per form, so a retry after a lost reply cannot create a second visit.
  const key = useRef(crypto.randomUUID());
  const canAssign = useCan(Permission.scheduling.assignments.assign);
  const canOverride = useCan(Permission.scheduling.assignments.override);
  const canSeries = useCan(Permission.scheduling.series.create);
  const canEditSeries = useCan(Permission.scheduling.series.update);
  const clients = useRecordPage<Client>('/clients', {
    pageSize: 100,
    direction: 'asc',
    status: 'active',
  });
  const locations = useRecord<Location[]>(
    `/clients/${draft.clientId}/locations`,
    draft.clientId !== '',
  );
  const people = useRecord<Person[]>('/schedule/people');
  const write = useWrite();

  const set = (patch: Partial<VisitDraft>) => {
    setDraft({ ...draft, ...patch });
    setCheck(null);
    setOverride('');
  };
  const places = locations.data ?? [];
  const locationId =
    draft.locationId || (places.find((place) => place.isPrimary) ?? places[0])?.id || '';

  const body = () => ({
    locationId,
    ...toMinutes(draft.start, draft.end),
    service: blankToNull(draft.service),
    instructions: blankToNull(draft.instructions),
  });

  /** Asks the API about the caregiver. True if there is nothing to show first. */
  async function checked(): Promise<boolean> {
    const unchanged =
      visit !== null &&
      draft.caregiverId === visit.caregiverId &&
      draft.date === visit.date &&
      draft.start === timeText(visit.startMinute) &&
      draft.end === timeText(visit.endMinute);
    if (!draft.caregiverId || unchanged) {
      return true;
    }
    const result = await api.post<Check>(`${API}/schedule/check`, {
      visitId: visit?.id ?? null,
      clientId: draft.clientId,
      date: draft.date,
      ...toMinutes(draft.start, draft.end),
      caregiverId: draft.caregiverId,
    });
    setCheck(result);
    return result.outcome === 'eligible' && result.engagement !== 'contractor';
  }

  async function save() {
    const overrideReason = blankToNull(override);
    const caregiverId = draft.caregiverId || null;
    const result = (await write.mutateAsync(
      visit
        ? {
            method: 'PUT',
            path: `/schedule/visits/${visit.id}`,
            body: {
              ...body(),
              date: draft.date,
              caregiverId,
              scope,
              overrideReason,
              version: visit.version,
            },
          }
        : repeat
          ? {
              method: 'POST',
              path: '/schedule/series',
              idempotencyKey: key.current,
              body: {
                ...body(),
                clientId: draft.clientId,
                caregiverId,
                weekdays,
                startsOn: draft.date,
                endsOn: blankToNull(endsOn),
              },
            }
          : {
              method: 'POST',
              path: '/schedule/visits',
              idempotencyKey: key.current,
              body: {
                ...body(),
                clientId: draft.clientId,
                date: draft.date,
                caregiverId,
                overrideReason,
              },
            },
    )) as Bulk;
    const left = result.leftOpen ?? [];
    if (left.length > 0) {
      toast.warning(
        `${left.length} ${left.length === 1 ? 'visit was' : 'visits were'} left open. ${
          left[0] ? `${dayLabel(left[0].date)}: ${left[0].reason}` : ''
        }`,
      );
    }
    toast.success(visit ? 'Visit saved' : repeat ? 'Series created' : 'Visit created');
    onDone();
  }

  async function submit(confirmed: boolean) {
    const problem = !draft.clientId
      ? 'Choose a client'
      : !locationId
        ? 'This client has no service location yet'
        : !draft.date || !draft.start || !draft.end
          ? 'Enter the date and times'
          : repeat && weekdays.length === 0
            ? 'Choose the days it repeats on'
            : null;
    setMissing(problem);
    if (problem) {
      return;
    }
    try {
      if (confirmed || (await checked())) {
        await save();
      }
    } catch (error) {
      // The mutation's own error shows below; a failed check has nowhere else to go.
      if (!(error instanceof ApiError) || write.error !== error) {
        setMissing(error instanceof Error ? error.message : 'Something went wrong');
      }
    }
  }

  const blocked = check?.outcome === 'blocked';
  const offerOnly = check?.engagement === 'contractor' && !repeat;
  const mayOverride = blocked && check.overridable && canOverride && !repeat && scope === 'this';

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      {missing ? <Alert>{missing}</Alert> : null}
      {write.error && write.error.message !== missing ? <Alert>{write.error.message}</Alert> : null}
      <SelectField
        label="Client"
        disabled={visit !== null}
        value={draft.clientId}
        onChange={(event) => set({ clientId: event.target.value, locationId: '' })}
        options={[
          ...(visit
            ? [{ value: visit.clientId, label: visit.clientName }]
            : [
                { value: '', label: 'Choose a client' },
                ...(clients.data?.items ?? []).map((client) => ({
                  value: client.id,
                  label: client.name,
                })),
              ]),
        ]}
      />
      <SelectField
        label="Service location"
        value={locationId}
        onChange={(event) => set({ locationId: event.target.value })}
        options={places.map((place) => ({
          value: place.id,
          label: `${place.label}, ${place.addressLine1}`,
        }))}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          label={repeat ? 'Starts on' : 'Date'}
          type="date"
          value={draft.date}
          onChange={(event) => set({ date: event.target.value })}
        />
        <TextField
          label="Start time"
          type="time"
          value={draft.start}
          onChange={(event) => set({ start: event.target.value })}
        />
        <TextField
          label="End time"
          type="time"
          value={draft.end}
          onChange={(event) => set({ end: event.target.value })}
        />
      </div>
      <TextField
        label="Service"
        value={draft.service}
        onChange={(event) => set({ service: event.target.value })}
      />
      <TextAreaField
        label="Instructions for the caregiver"
        value={draft.instructions}
        onChange={(event) => set({ instructions: event.target.value })}
      />
      <SelectField
        label="Caregiver"
        disabled={!canAssign}
        value={draft.caregiverId}
        onChange={(event) => set({ caregiverId: event.target.value })}
        options={[
          { value: '', label: 'Leave open' },
          ...(people.data ?? []).map((person) => ({
            value: person.id,
            label: `${person.name}${
              person.engagement ? ` (${person.engagement})` : ' (no engagement)'
            }`,
          })),
        ]}
      />
      {visit === null && canSeries ? (
        <fieldset className="flex flex-col rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Repeat</legend>
          <CheckboxField
            label="Repeat every week"
            checked={repeat}
            onChange={(event) => setRepeat(event.target.checked)}
          />
          {repeat ? (
            <>
              <div className="flex flex-wrap gap-4">
                {WEEKDAYS.map((label, day) => (
                  <CheckboxField
                    key={label}
                    label={label}
                    checked={weekdays.includes(day)}
                    onChange={(event) =>
                      setWeekdays(
                        event.target.checked
                          ? [...weekdays, day]
                          : weekdays.filter((item) => item !== day),
                      )
                    }
                  />
                ))}
              </div>
              <TextField
                label="Ends on"
                type="date"
                hint="Leave blank if ongoing"
                value={endsOn}
                onChange={(event) => setEndsOn(event.target.value)}
              />
            </>
          ) : null}
        </fieldset>
      ) : null}
      {visit?.seriesId && canEditSeries ? (
        <SelectField
          label="Apply changes to"
          value={scope}
          onChange={(event) => setScope(event.target.value)}
          options={[
            { value: 'this', label: 'This occurrence' },
            { value: 'future', label: 'This and future' },
            { value: 'all', label: 'Entire series (completed visits stay as they are)' },
          ]}
        />
      ) : null}
      {check && (check.findings.length > 0 || offerOnly) ? (
        <section
          aria-label="Checks"
          className="flex flex-col gap-2 rounded-md border border-border-strong bg-muted p-3"
        >
          <p className="font-medium">{blocked ? 'Assignment blocked' : 'Check before saving'}</p>
          <ul className="flex flex-col gap-1">
            {check.findings.map((finding) => (
              <li key={finding.code}>
                <strong>{finding.severity === 'block' ? 'Blocked' : 'Warning'}:</strong>{' '}
                {finding.message}
              </li>
            ))}
            {offerOnly ? (
              <li>
                <strong>Contractor:</strong> leave the visit open and send an offer from Coverage.
              </li>
            ) : null}
          </ul>
          {mayOverride && !offerOnly ? (
            <TextField
              label="Override reason"
              value={override}
              onChange={(event) => setOverride(event.target.value)}
            />
          ) : null}
        </section>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        {check && !offerOnly && (!blocked || mayOverride) ? (
          <Button
            variant={blocked ? 'destructive' : 'primary'}
            disabled={blocked && !override.trim()}
            loading={write.isPending}
            onClick={() => void submit(true)}
          >
            {blocked ? 'Override and save' : 'Save anyway'}
          </Button>
        ) : (
          <Button type="submit" loading={write.isPending} disabled={Boolean(check) && !repeat}>
            {visit ? 'Save visit' : repeat ? 'Create series' : 'Create visit'}
          </Button>
        )}
      </div>
    </form>
  );
}
