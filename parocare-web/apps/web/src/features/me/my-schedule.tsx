'use client';

import { Permission, useCan } from '@parocare/permissions';
import { Button, EmptyState, NoAccessState, PageHeader, StatusBadge } from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';

import { useRecord, type Data } from '../records/api';
import { addDays, dayLabel, timeRange } from '../records/clock-text';
import { Loaded } from '../records/query-state';

type Schedule = Data<'/api/v1/me/schedule'>;

export const VISIT_STATUS = {
  scheduled: { label: 'Assigned', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'warning' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
} as const;

function Visits() {
  const [from, setFrom] = useState<string | null>(null);
  const schedule = useRecord<Schedule>(`/me/schedule${from ? `?from=${from}` : ''}`);
  return (
    <Loaded query={schedule}>
      {(data) => {
        const dates = [...new Set(data.visits.map((visit) => visit.date))];
        return (
          <>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="small"
                onClick={() => setFrom(addDays(data.from, -14))}
              >
                Earlier
              </Button>
              <Button variant="outline" size="small" onClick={() => setFrom(null)}>
                Today
              </Button>
              <Button
                variant="outline"
                size="small"
                onClick={() => setFrom(addDays(data.from, 14))}
              >
                Later
              </Button>
            </div>
            {dates.length === 0 ? (
              <EmptyState
                title="No visits in these two weeks"
                message={`From ${dayLabel(data.from)}`}
              />
            ) : null}
            {dates.map((date) => (
              <section key={date} aria-label={dayLabel(date)} className="flex flex-col gap-2">
                <h2 className="text-base font-semibold">
                  {dayLabel(date)}
                  {date === data.today ? ' · Today' : ''}
                </h2>
                {data.visits
                  .filter((visit) => visit.date === date)
                  .map((visit) => (
                    <Link
                      key={visit.id}
                      href={`/my/visits/${visit.id}`}
                      className="flex flex-col gap-1 rounded-lg border bg-card p-4 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{visit.clientName}</span>
                        <StatusBadge tone={VISIT_STATUS[visit.status].tone}>
                          {VISIT_STATUS[visit.status].label}
                        </StatusBadge>
                      </span>
                      <span>{timeRange(visit)}</span>
                      <span className="text-muted-foreground">{visit.address}</span>
                    </Link>
                  ))}
              </section>
            ))}
          </>
        );
      }}
    </Loaded>
  );
}

export function MySchedule() {
  const canRead = useCan(Permission.selfService.schedule.read);
  return (
    <>
      <PageHeader title="My schedule" />
      {canRead ? <Visits /> : <NoAccessState />}
    </>
  );
}
