'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Button,
  cn,
  Dialog,
  EmptyState,
  NoAccessState,
  PageHeader,
  SelectField,
} from '@parocare/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { useRecord, useWrite } from '../../records/api';
import { addDays, dayLabel, timeRange } from '../../records/clock-text';
import { Loaded } from '../../records/query-state';
import { blankToNull } from '../../records/values';
import { rowsFor, TONE_LABELS, toneOf, type Tone, type View, type Visit, type Week } from './model';
import { PublishDialog } from './publish-dialog';
import { VisitDrawer } from './visit-drawer';
import { draftOf, emptyDraft, VisitForm, type VisitDraft } from './visit-form';

const edges: Record<Tone, string> = {
  assigned: 'border-l-primary',
  open: 'border-l-warning',
  problem: 'border-l-destructive',
  done: 'border-l-success',
  cancelled: 'border-l-border-strong opacity-60',
};

function VisitBlock({ visit, view, onOpen }: { visit: Visit; view: View; onOpen: () => void }) {
  const tone = toneOf(visit);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'flex w-full flex-col items-start rounded-sm border border-l-4 bg-card p-2 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
        edges[tone],
      )}
    >
      <span className="font-semibold">{timeRange(visit)}</span>
      <span>{view === 'caregiver' ? visit.clientName : (visit.caregiverName ?? 'Open shift')}</span>
      <span className="text-muted-foreground">
        {TONE_LABELS[tone]}
        {visit.status === 'scheduled' && !visit.published ? ' · Draft' : ''}
      </span>
    </button>
  );
}

type Editing = { draft: VisitDraft; visit: Visit | null };

function Grid({ week, view }: { week: Week; view: View }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const write = useWrite();
  const canCreate = useCan(Permission.scheduling.visits.create);
  const days = Array.from({ length: 7 }, (_, index) => addDays(week.weekStart, index));
  const rows = rowsFor(view, week.visits);
  const visit = week.visits.find((item) => item.id === selected);

  async function makeOpen(target: Visit) {
    try {
      await write.mutateAsync({
        method: 'PUT',
        path: `/schedule/visits/${target.id}`,
        body: {
          locationId: target.locationId,
          startMinute: target.startMinute,
          endMinute: target.endMinute,
          service: blankToNull(target.service ?? ''),
          instructions: blankToNull(target.instructions ?? ''),
          date: target.date,
          caregiverId: null,
          scope: 'this',
          overrideReason: null,
          version: target.version,
        },
      });
      toast.success('The visit is open');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change the visit');
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {canCreate ? (
          <Button
            variant="outline"
            onClick={() =>
              setEditing({
                draft: emptyDraft(week.weekStart < week.today ? week.today : week.weekStart),
                visit: null,
              })
            }
          >
            New visit
          </Button>
        ) : null}
        <Can need={Permission.scheduling.publication.publish}>
          <PublishDialog date={week.weekStart} />
        </Can>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No visits to show this week" />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-4xl table-fixed border-collapse text-left">
            <caption className="sr-only">Weekly schedule</caption>
            <thead>
              <tr className="border-b bg-muted">
                <th scope="col" className="w-36 p-2 text-xs font-semibold">
                  {view === 'caregiver' ? 'Caregiver' : 'Client'}
                </th>
                {days.map((date) => (
                  <th
                    key={date}
                    scope="col"
                    aria-current={date === week.today ? 'date' : undefined}
                    className={cn(
                      'p-2 text-xs font-semibold',
                      date === week.today && 'text-primary-hover underline',
                    )}
                  >
                    {dayLabel(date)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-b align-top last:border-0">
                  <th scope="row" className="p-2 font-medium break-words">
                    {row.label}
                  </th>
                  {days.map((date) => (
                    <td key={date} className="p-1">
                      <div className="flex flex-col gap-1">
                        {row.visits
                          .filter((item) => item.date === date)
                          .map((item) => (
                            <VisitBlock
                              key={item.id}
                              visit={item}
                              view={view}
                              onOpen={() => setSelected(item.id)}
                            />
                          ))}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visit && !editing ? (
        <VisitDrawer
          visit={visit}
          today={week.today}
          onClose={() => setSelected(null)}
          onEdit={(target) => setEditing({ draft: draftOf(target), visit: target })}
          onDuplicate={(target) =>
            setEditing({
              draft: {
                ...draftOf(target),
                caregiverId: '',
                date: target.date < week.today ? week.today : target.date,
              },
              visit: null,
            })
          }
          onOpenShift={(target) => void makeOpen(target)}
        />
      ) : null}
      {editing ? (
        <Dialog
          title={editing.visit ? 'Edit visit' : 'New visit'}
          description="Constraints are checked when you save."
          open
          onOpenChange={(open) => {
            if (!open) {
              setEditing(null);
            }
          }}
        >
          <VisitForm
            initial={editing.draft}
            visit={editing.visit}
            onDone={() => {
              setEditing(null);
              setSelected(null);
            }}
          />
        </Dialog>
      ) : null}
    </>
  );
}

function Schedule() {
  const [date, setDate] = useState<string | null>(null);
  const [view, setView] = useState<View>('client');
  const week = useRecord<Week>(`/schedule/week${date ? `?date=${date}` : ''}`);
  return (
    <Loaded query={week}>
      {(data) => (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous week"
              onClick={() => setDate(addDays(data.weekStart, -7))}
            >
              <ChevronLeft aria-hidden className="size-4" />
            </Button>
            <Button variant="outline" size="small" onClick={() => setDate(null)}>
              This week
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next week"
              onClick={() => setDate(addDays(data.weekStart, 7))}
            >
              <ChevronRight aria-hidden className="size-4" />
            </Button>
            <p className="font-medium">
              {dayLabel(data.weekStart)} – {dayLabel(addDays(data.weekStart, 6))}
            </p>
            <SelectField
              label="View"
              value={view}
              onChange={(event) => setView(event.target.value as View)}
              options={[
                { value: 'client', label: 'Clients' },
                { value: 'caregiver', label: 'Caregivers' },
                { value: 'open', label: 'Open shifts' },
                { value: 'problems', label: 'Problems' },
              ]}
            />
          </div>
          <Grid week={data} view={view} />
        </>
      )}
    </Loaded>
  );
}

export function WeekPage() {
  const canRead = useCan(Permission.scheduling.visits.read);
  return (
    <>
      <PageHeader
        title="Weekly schedule"
        description="Create visits, assign caregivers and publish the week. Click a visit to open it."
      />
      {canRead ? <Schedule /> : <NoAccessState />}
    </>
  );
}
