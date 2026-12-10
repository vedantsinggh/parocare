'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  Details,
  Dialog,
  NoAccessState,
  PageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useWrite } from '../../records/api';
import { Loaded } from '../../records/query-state';
import { EditIncident } from './incident-form';
import { KINDS, SEVERITIES, STATUSES, incidentNumber, type IncidentDetail } from './model';

/** A dialog with one text box, for resolving, reopening and adding to the timeline. */
function TextDialog({
  title,
  trigger,
  label,
  path,
  body,
  done,
  kinds,
}: {
  title: string;
  trigger: string;
  label: string;
  path: string;
  body: (text: string, kind: string) => object;
  done: string;
  kinds?: Array<{ value: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [kind, setKind] = useState(kinds?.[0]?.value ?? '');
  const write = useWrite();
  async function save() {
    try {
      await write.mutateAsync({ method: 'POST', path, body: body(text, kind) });
      toast.success(done);
      setText('');
      setOpen(false);
    } catch {
      // Shown below.
    }
  }
  return (
    <Dialog
      title={title}
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="outline">{trigger}</Button>}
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
        {kinds ? (
          <SelectField
            label="Type"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            options={kinds}
          />
        ) : null}
        <TextAreaField
          label={label}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={write.isPending} disabled={!text.trim()}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Actions({ incident }: { incident: IncidentDetail }) {
  const path = `/incidents/${incident.id}`;
  return (
    <div className="flex flex-wrap gap-2">
      <Can need={Permission.incidents.records.update}>
        {incident.status === 'open' ? (
          <>
            <TextDialog
              title="Add to the timeline"
              trigger="Add note or action"
              label="What was noted or done"
              path={`${path}/entries`}
              kinds={[
                { value: 'action', label: 'Action taken' },
                { value: 'note', label: 'Note' },
              ]}
              body={(text, kind) => ({ kind, body: text })}
              done="Added to the timeline"
            />
            <EditIncident incident={incident} />
          </>
        ) : null}
      </Can>
      <Can need={Permission.incidents.records.resolve}>
        {incident.status === 'open' ? (
          <TextDialog
            title={`Resolve ${incidentNumber(incident)}`}
            trigger="Resolve"
            label="How it was resolved (required)"
            path={`${path}/resolve`}
            body={(text) => ({ resolution: text, version: incident.version })}
            done="Incident resolved"
          />
        ) : (
          <TextDialog
            title={`Reopen ${incidentNumber(incident)}`}
            trigger="Reopen"
            label="Why are you reopening it? (required)"
            path={`${path}/reopen`}
            body={(text) => ({ reason: text, version: incident.version })}
            done="Incident reopened"
          />
        )}
      </Can>
    </div>
  );
}

function Body({ id }: { id: string }) {
  const incident = useRecord<IncidentDetail>(`/incidents/${id}`);
  return (
    <Loaded query={incident}>
      {(record) => (
        <>
          <PageHeader
            title={`${incidentNumber(record)} · ${record.summary}`}
            action={<Actions incident={record} />}
          />
          <div className="flex gap-2">
            <StatusBadge tone={STATUSES[record.status].tone}>
              {STATUSES[record.status].label}
            </StatusBadge>
            <StatusBadge tone={SEVERITIES[record.severity].tone}>
              {SEVERITIES[record.severity].label} severity
            </StatusBadge>
          </div>
          <Details
            items={[
              ['Details', record.description],
              ['Owner', record.ownerName ?? 'Nobody yet'],
              ['Client', record.clientName],
              ['Caregiver', record.caregiverName],
              ['Reported', new Date(record.reportedAt).toLocaleString('en-CA')],
              ['Resolution', record.resolution],
            ]}
          />
          <section aria-label="Timeline" className="flex flex-col gap-2">
            <h2 className="font-medium">Timeline</h2>
            <p className="text-muted-foreground">Entries can’t be edited or deleted.</p>
            <ol className="flex flex-col gap-2">
              {record.timeline.map((entry, index) => (
                <li key={`${entry.at}${index}`} className="rounded-md border p-3">
                  <p className="font-medium">{KINDS[entry.kind]}</p>
                  <p>{entry.body}</p>
                  <p className="text-muted-foreground">
                    {entry.by} · {new Date(entry.at).toLocaleString('en-CA')}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </Loaded>
  );
}

export function IncidentPage({ id }: { id: string }) {
  const canRead = useCan(Permission.incidents.records.read);
  return (
    <>
      <Link href="/incidents" className="text-primary underline">
        Back to incidents
      </Link>
      {canRead ? <Body id={id} /> : <NoAccessState />}
    </>
  );
}
