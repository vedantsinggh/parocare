'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import { Button, Details, Drawer, StatusBadge } from '@parocare/ui';
import Link from 'next/link';
import { z } from 'zod';

import { useRecord } from '../../records/api';
import { dayLabel, hoursText, timeRange } from '../../records/clock-text';
import { FormDialog } from '../../records/form-dialog';
import { required } from '../../records/values';
import { TONE_LABELS, toneOf, type Evidence, type Visit } from './model';

const reasonSchema = z.object({ reason: required('a reason', 500) });
const cancelSchema = z.object({
  reason: required('a reason', 500),
  scope: z.enum(['this', 'future', 'all']),
});

const tones = {
  assigned: 'info',
  open: 'warning',
  problem: 'error',
  done: 'success',
  cancelled: 'neutral',
} as const;

function Worked({ visit }: { visit: Visit }) {
  const evidence = useRecord<Evidence>(`/schedule/visits/${visit.id}/evidence`);
  if (!evidence.data) {
    return null;
  }
  const { clock, actualMinutes, notes } = evidence.data;
  const at = (type: 'in' | 'out') => clock.find((item) => item.type === type)?.at ?? '';
  return (
    <>
      <Details
        items={[
          ['Clocked in', at('in')],
          ['Clocked out', at('out')],
          ['Scheduled', hoursText(visit.endMinute - visit.startMinute)],
          ['Actual', actualMinutes === null ? '' : `${actualMinutes} min`],
        ]}
      />
      {notes.length > 0 ? (
        <ul aria-label="Visit notes" className="flex flex-col gap-2">
          {notes.map((note) => (
            <li key={note.id} className="rounded-md border p-3">
              <p className="whitespace-pre-wrap break-words">{note.body}</p>
              <p className="text-xs text-muted-foreground">{note.at}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

type VisitDrawerProps = {
  visit: Visit;
  today: string;
  onClose: () => void;
  onEdit: (visit: Visit) => void;
  onDuplicate: (visit: Visit) => void;
  onOpenShift: (visit: Visit) => void;
};

export function VisitDrawer({
  visit,
  today,
  onClose,
  onEdit,
  onDuplicate,
  onOpenShift,
}: VisitDrawerProps) {
  const canClock = useCan(Permission.verification.clock.read);
  const tone = toneOf(visit);
  const editable = visit.status === 'scheduled' && visit.date >= today;
  const scopes = [
    { value: 'this', label: 'This occurrence' },
    ...(visit.seriesId
      ? [
          { value: 'future', label: 'This and future' },
          { value: 'all', label: 'Entire series' },
        ]
      : []),
  ];

  return (
    <Drawer
      title="Visit details"
      description={`${dayLabel(visit.date)} · ${timeRange(visit)}`}
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <div className="flex flex-wrap gap-2">
        <StatusBadge tone={tones[tone]}>{TONE_LABELS[tone]}</StatusBadge>
        {visit.status === 'scheduled' ? (
          <StatusBadge>{visit.published ? 'Published' : 'Draft'}</StatusBadge>
        ) : null}
        {visit.escalated ? <StatusBadge tone="error">Escalated</StatusBadge> : null}
      </div>
      {visit.problems.length > 0 ? (
        <ul aria-label="Problems" className="rounded-md border border-border-strong bg-muted p-3">
          {visit.problems.map((problem) => (
            <li key={problem.code}>{problem.message}</li>
          ))}
        </ul>
      ) : null}
      <Details
        items={[
          ['Client', visit.clientName],
          ['Location', `${visit.locationLabel}, ${visit.address}`],
          [
            'Caregiver',
            visit.caregiverName
              ? `${visit.caregiverName} (${visit.assignedAs ?? ''})`
              : 'Open, needs assignment',
          ],
          ['Service', visit.service],
          ['Instructions', visit.instructions],
          ['Series', visit.seriesId ? 'Part of a weekly series' : 'Single visit'],
          ...(visit.overrideReason
            ? ([['Override', visit.overrideReason]] as Array<[string, string]>)
            : []),
          ...(visit.cancelReason
            ? ([['Cancelled', visit.cancelReason]] as Array<[string, string]>)
            : []),
        ]}
      />
      {canClock && (visit.status === 'in_progress' || visit.status === 'completed') ? (
        <Worked visit={visit} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {editable ? (
          <Can need={Permission.scheduling.visits.update}>
            <Button onClick={() => onEdit(visit)}>Edit visit</Button>
            {visit.caregiverId ? (
              <Can need={Permission.scheduling.assignments.assign}>
                <Button variant="outline" onClick={() => onOpenShift(visit)}>
                  Make open
                </Button>
              </Can>
            ) : null}
          </Can>
        ) : null}
        {editable && (!visit.caregiverId || visit.problems.length > 0) ? (
          <Can need={Permission.coverage.suggestions.read}>
            <Button asChild variant="outline">
              <Link href={`/coverage/${visit.id}`}>Find cover</Link>
            </Button>
          </Can>
        ) : null}
        <Can need={Permission.scheduling.visits.create}>
          <Button variant="outline" onClick={() => onDuplicate(visit)}>
            Duplicate
          </Button>
        </Can>
        {editable && visit.caregiverId ? (
          <Can need={Permission.coverage.callOffs.create}>
            <FormDialog
              title="Record call-off"
              description={`${visit.caregiverName ?? ''} cannot come. The visit becomes open.`}
              trigger={<Button variant="outline">Record call-off</Button>}
              schema={reasonSchema}
              initial={{ reason: '' }}
              fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
              write={({ reason }) => ({
                method: 'POST',
                path: `/coverage/visits/${visit.id}/call-off`,
                body: { reason, version: visit.version },
              })}
              done="Call-off recorded"
              submit="Record call-off"
            />
          </Can>
        ) : null}
        {editable ? (
          <Can need={Permission.scheduling.visits.cancel}>
            <FormDialog
              title="Cancel visit"
              description="It stays in the history as cancelled."
              trigger={<Button variant="destructive">Cancel visit</Button>}
              schema={cancelSchema}
              initial={{ reason: '', scope: 'this' as 'this' | 'future' | 'all' }}
              fields={[
                { name: 'reason', label: 'Reason', type: 'textarea' },
                { name: 'scope', label: 'Cancel', type: 'select', options: scopes },
              ]}
              write={(values) => ({
                method: 'POST',
                path: `/schedule/visits/${visit.id}/cancel`,
                body: { ...values, version: visit.version },
              })}
              done="Visit cancelled"
              submit="Confirm cancellation"
            />
          </Can>
        ) : null}
      </div>
    </Drawer>
  );
}
