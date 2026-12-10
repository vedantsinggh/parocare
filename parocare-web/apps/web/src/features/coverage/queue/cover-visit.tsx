'use client';

import { Can, Permission, useCan } from '@parocare/permissions';
import {
  Alert,
  Button,
  Details,
  EmptyState,
  NoAccessState,
  PageHeader,
  StatusBadge,
  type StatusTone,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';

import { useRecord, useWrite, type Data } from '../../records/api';
import { dayLabel, hoursText, timeRange } from '../../records/clock-text';
import { FormDialog } from '../../records/form-dialog';
import { Loaded } from '../../records/query-state';
import { blankToNull, optional, required } from '../../records/values';

type Result = Data<'/api/v1/coverage/visits/{id}/suggestions'>;
type Suggestion = Result['suggestions'][number];
type Offer = Data<'/api/v1/coverage/visits/{id}/offers'>[number];

const outcomes: Record<Suggestion['outcome'], { label: string; tone: StatusTone }> = {
  eligible: { label: 'Suitable', tone: 'success' },
  warning: { label: 'Check first', tone: 'warning' },
  blocked: { label: 'Not eligible', tone: 'error' },
};
const engagementLabels = {
  employee: 'Employee',
  contractor: 'Contractor',
} as const;
const offerStatuses: Record<Offer['status'], { label: string; tone: StatusTone }> = {
  pending: { label: 'Waiting', tone: 'info' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'neutral' },
  expired: { label: 'No response', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
};

const offerSchema = z.object({
  hours: z.string().refine((value) => {
    const minutes = Number(value) * 60;
    return Number.isInteger(minutes) && minutes >= 1 && minutes <= 10_080;
  }, 'Enter the hours to answer, up to 168'),
  message: optional(500),
});
const overrideSchema = z.object({ reason: required('a reason', 500) });

function Person({ person, result }: { person: Suggestion; result: Result }) {
  const { visit, defaultDeadlineMinutes } = result;
  const canOverride = useCan(Permission.scheduling.assignments.override);
  const write = useWrite();
  const open = visit.status === 'scheduled' && !visit.caregiverId;
  const overridable =
    person.outcome === 'blocked' &&
    person.concerns
      .filter((item) => item.severity === 'block')
      .every((item) => ['credentialMissing', 'credentialExpired'].includes(item.code));
  const assign = async () => {
    try {
      await write.mutateAsync({
        method: 'POST',
        path: `/coverage/visits/${visit.id}/assign`,
        body: { caregiverId: person.caregiverId, overrideReason: null },
      });
      toast.success(`${person.name} assigned`);
    } catch {
      // Shown below.
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{person.name}</span>
        <StatusBadge tone={outcomes[person.outcome].tone}>
          {outcomes[person.outcome].label}
        </StatusBadge>
        <span className="text-muted-foreground">
          {person.engagement ? engagementLabels[person.engagement] : 'No engagement'}
          {person.phone ? ` · ${person.phone}` : ''}
        </span>
      </div>
      {person.reasons.length > 0 ? <p>{person.reasons.join(' · ')}</p> : null}
      {person.concerns.length > 0 ? (
        <ul className="text-muted-foreground">
          {person.concerns.map((concern) => (
            <li key={concern.code}>{concern.message}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Week: {hoursText(person.weeklyMinutesBefore)} → {hoursText(person.weeklyMinutesAfter)}
        {person.preferredWeeklyMinutes === null
          ? ''
          : ` (prefers ${hoursText(person.preferredWeeklyMinutes)})`}
        {person.sameDay.length > 0
          ? ` · Also that day: ${person.sameDay.map(timeRange).join(', ')}`
          : ' · No other visits that day'}
      </p>
      {write.error ? <Alert>{write.error.message}</Alert> : null}
      {open && person.outcome !== 'blocked' && person.engagement === 'employee' ? (
        <Can need={Permission.scheduling.assignments.assign}>
          <div>
            <Button
              size="small"
              loading={write.isPending}
              aria-label={`Assign ${person.name}`}
              onClick={() => void assign()}
            >
              Assign
            </Button>
          </div>
        </Can>
      ) : null}
      {open && overridable && person.engagement === 'employee' && canOverride ? (
        <div>
          <FormDialog
            title={`Override and assign ${person.name}`}
            description="The reason is recorded."
            trigger={
              <Button variant="outline" size="small" aria-label={`Override for ${person.name}`}>
                Override
              </Button>
            }
            schema={overrideSchema}
            initial={{ reason: '' }}
            fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
            write={({ reason }) => ({
              method: 'POST',
              path: `/coverage/visits/${visit.id}/assign`,
              body: { caregiverId: person.caregiverId, overrideReason: reason },
            })}
            done={`${person.name} assigned`}
            submit="Override and assign"
          />
        </div>
      ) : null}
      {open && person.outcome !== 'blocked' && person.engagement === 'contractor' ? (
        person.canSignIn ? (
          <Can need={Permission.coverage.offers.create}>
            <div>
              <FormDialog
                title={`Offer to ${person.name}`}
                trigger={
                  <Button size="small" aria-label={`Send offer to ${person.name}`}>
                    Send offer
                  </Button>
                }
                schema={offerSchema}
                initial={{
                  hours: defaultDeadlineMinutes === null ? '' : String(defaultDeadlineMinutes / 60),
                  message: '',
                }}
                fields={[
                  { name: 'hours', label: 'Hours to answer' },
                  { name: 'message', label: 'Message', type: 'textarea' },
                ]}
                write={({ hours, message }) => ({
                  method: 'POST',
                  path: `/coverage/visits/${visit.id}/offers`,
                  body: {
                    caregiverId: person.caregiverId,
                    deadlineMinutes: Math.round(Number(hours) * 60),
                    message: blankToNull(message),
                  },
                })}
                done="Offer sent"
                submit="Send offer"
              />
            </div>
          </Can>
        ) : (
          <p className="text-muted-foreground">No sign-in account, so please phone them.</p>
        )
      ) : null}
    </li>
  );
}

function Offers({ visitId }: { visitId: string }) {
  const offers = useRecord<Offer[]>(`/coverage/visits/${visitId}/offers`);
  const write = useWrite();
  const [pending, setPending] = useState<{ id: string; action: 'confirm' | 'withdraw' } | null>(
    null,
  );
  const act = async (id: string, action: 'confirm' | 'withdraw') => {
    setPending({ id, action });
    try {
      await write.mutateAsync({ method: 'POST', path: `/coverage/offers/${id}/${action}` });
      toast.success(action === 'confirm' ? 'Visit covered' : 'Offer withdrawn');
    } catch {
      // Shown below.
    } finally {
      setPending(null);
    }
  };
  if (!offers.data?.length) {
    return null;
  }
  return (
    <section aria-labelledby="offers" className="flex flex-col gap-2">
      <h2 id="offers" className="text-lg font-semibold">
        Offers
      </h2>
      {write.error ? <Alert>{write.error.message}</Alert> : null}
      <ul className="divide-y rounded-lg border bg-card">
        {offers.data.map((offer) => (
          <li key={offer.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{offer.caregiverName}</span>
              <StatusBadge tone={offerStatuses[offer.status].tone}>
                {offerStatuses[offer.status].label}
              </StatusBadge>
              <span className="text-muted-foreground">
                {offer.closedReason ?? `Answer by ${offer.deadlineText}`}
              </span>
            </div>
            <div className="flex gap-2">
              {offer.status === 'accepted' ? (
                <Can need={Permission.coverage.offers.confirm}>
                  <Button
                    size="small"
                    loading={pending?.id === offer.id && pending.action === 'confirm'}
                    disabled={write.isPending}
                    aria-label={`Confirm ${offer.caregiverName}`}
                    onClick={() => void act(offer.id, 'confirm')}
                  >
                    Confirm
                  </Button>
                </Can>
              ) : null}
              {offer.status === 'accepted' || offer.status === 'pending' ? (
                <Can need={Permission.coverage.offers.create}>
                  <Button
                    variant="outline"
                    size="small"
                    loading={pending?.id === offer.id && pending.action === 'withdraw'}
                    disabled={write.isPending}
                    aria-label={`Withdraw offer to ${offer.caregiverName}`}
                    onClick={() => void act(offer.id, 'withdraw')}
                  >
                    Withdraw
                  </Button>
                </Can>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cover({ id }: { id: string }) {
  const result = useRecord<Result>(`/coverage/visits/${id}/suggestions`);
  const canOffers = useCan(Permission.coverage.offers.read);
  return (
    <Loaded query={result}>
      {(data) => {
        const { visit, suggestions } = data;
        const possible = suggestions.filter((item) => item.outcome !== 'blocked');
        const blocked = suggestions.filter((item) => item.outcome === 'blocked');
        return (
          <>
            <PageHeader
              title="Cover visit"
              description={`${dayLabel(visit.date)} · ${timeRange(visit)} · ${visit.clientName}`}
            />
            <Details
              items={[
                ['Location', visit.address],
                ['Service', visit.service],
                ['Caregiver', visit.caregiverName ?? 'Open'],
                ['Problems', visit.problems.map((problem) => problem.message).join('. ')],
              ]}
            />
            {visit.caregiverId && visit.problems.length > 0 ? (
              <Alert>
                {visit.caregiverName} is still assigned. Record a call-off or make the visit open
                from the schedule before covering it.
              </Alert>
            ) : null}
            {visit.caregiverId && visit.problems.length === 0 ? (
              <Alert tone="success">Covered by {visit.caregiverName}</Alert>
            ) : null}
            {canOffers ? <Offers visitId={id} /> : null}
            <section aria-labelledby="suggestions" className="flex flex-col gap-2">
              <h2 id="suggestions" className="text-lg font-semibold">
                Eligible caregivers
              </h2>
              {possible.length === 0 ? (
                <EmptyState title="Nobody is eligible" />
              ) : (
                <ul className="flex flex-col gap-2">
                  {possible.map((person) => (
                    <Person key={person.caregiverId} person={person} result={data} />
                  ))}
                </ul>
              )}
            </section>
            {blocked.length > 0 ? (
              <details open>
                <summary className="cursor-pointer font-medium">
                  Not eligible — why ({blocked.length})
                </summary>
                <ul className="mt-2 flex flex-col gap-2">
                  {blocked.map((person) => (
                    <Person key={person.caregiverId} person={person} result={data} />
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        );
      }}
    </Loaded>
  );
}

export function CoverVisit({ id }: { id: string }) {
  const canRead = useCan(Permission.coverage.suggestions.read);
  return (
    <>
      <Link href="/coverage" className="text-primary underline">
        Back to coverage
      </Link>
      {canRead ? <Cover id={id} /> : <NoAccessState />}
    </>
  );
}
