'use client';

import { ApiError } from '@parocare/api';
import { useSession } from '@parocare/auth';
import { PlatformPermission, useCan } from '@parocare/permissions/platform';
import { Alert, Button, Dialog, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '@parocare/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { supportAgencyApi, supportSessionsApi } from './api';
import { useSupportSession } from './support-session-context';

export function SupportSessionDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const canRead = useCan(PlatformPermission.supportSessions.read);
  const canEnd = useCan(PlatformPermission.supportSessions.start);
  const { activeSession, setActiveSession, clearActiveSession, openAgencyAccess, notifyAgencySessionEnded } = useSupportSession();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [openError, setOpenError] = useState(false);
  const query = useQuery({ queryKey: ['platform-support-session', id], queryFn: () => supportSessionsApi.get(id), enabled: canRead });
  const session = query.data;
  const isOwner = session?.operatorId === user?.id;
  const canUseSupport = session?.status === 'active' && isOwner && canEnd;
  const agencySettings = useQuery({
    queryKey: ['support-agency-settings', session?.tenantId],
    queryFn: () => supportAgencyApi(session!.id).settings(),
    enabled: Boolean(canUseSupport),
    retry: false,
  });
  const end = useMutation({
    mutationFn: () => supportSessionsApi.end(id),
    onSuccess: async (ended) => {
      setConfirmEnd(false);
      notifyAgencySessionEnded(ended.id);
      clearActiveSession();
      await Promise.all([
        queryClient.setQueryData(['platform-support-session', id], ended),
        queryClient.invalidateQueries({ queryKey: ['platform-support-sessions'] }),
      ]);
    },
  });

  useEffect(() => {
    if (session?.status === 'active' && isOwner) setActiveSession(session);
    if (session && session.status !== 'active' && activeSession?.id === session.id) {
      clearActiveSession();
    }
  }, [session, isOwner, activeSession?.id, setActiveSession, clearActiveSession]);

  useEffect(() => {
    if (agencySettings.error instanceof ApiError && agencySettings.error.status === 401) {
      clearActiveSession();
      void queryClient.invalidateQueries({ queryKey: ['platform-support-session', id] });
    }
  }, [agencySettings.error, clearActiveSession, id, queryClient]);

  if (!canRead) return <EmptyState title="You don’t have support-session access" />;
  if (query.isPending) return <LoadingState label="Loading support session" />;
  if (query.isError) {
    return <ErrorState message={query.error instanceof ApiError ? query.error.message : 'Could not load this support session.'} onRetry={() => void query.refetch()} />;
  }

  const detail = query.data;
  const agencySettingsError = agencySettings.error instanceof ApiError
    ? agencySettings.error.message
    : 'Agency settings are unavailable.';
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Support session"
        description="Session access is read-only and expires automatically."
        action={<Button variant="outline" asChild><Link href="/support-sessions">All support sessions</Link></Button>}
      />
      {end.error ? <Alert>{end.error instanceof ApiError ? end.error.message : 'Could not end this session.'}</Alert> : null}
      <section className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2">
        <div><p className="text-sm text-muted-foreground">Status</p><StatusBadge tone={detail.status === 'active' ? 'success' : detail.status === 'expired' ? 'warning' : 'neutral'}>{detail.status}</StatusBadge></div>
        <div><p className="text-sm text-muted-foreground">Agency</p><Link className="font-mono text-sm underline" href={`/agencies/${detail.tenantId}`}>{detail.tenantId}</Link></div>
        <div><p className="text-sm text-muted-foreground">Operator</p><p className="font-mono text-sm">{detail.operatorId}</p></div>
        <div><p className="text-sm text-muted-foreground">Started</p><p>{new Date(detail.createdAt).toLocaleString()}</p></div>
        <div><p className="text-sm text-muted-foreground">Expires</p><p>{new Date(detail.expiresAt).toLocaleString()}</p></div>
        <div><p className="text-sm text-muted-foreground">Ended</p><p>{detail.endedAt ? new Date(detail.endedAt).toLocaleString() : '—'}</p></div>
        <div className="sm:col-span-2"><p className="text-sm text-muted-foreground">Justification</p><p className="whitespace-pre-wrap">{detail.justification}</p></div>
      </section>

      {canUseSupport ? (
        <section className="flex flex-col gap-3 rounded-lg border bg-card p-5">
          <h2 className="text-lg font-semibold">Read-only agency access</h2>
          <p className="text-sm text-muted-foreground">Open the agency app in a new tab. Support access uses this persisted session and ends at its expiry time.</p>
          {openError ? <Alert>Allow pop-ups for this site, then try again.</Alert> : null}
          <Button
            onClick={() => {
              setOpenError(!openAgencyAccess(detail));
            }}
          >
            Open agency read-only view
          </Button>
          {agencySettings.isPending ? <LoadingState label="Loading agency settings" /> : null}
          {agencySettings.isError ? <ErrorState message={agencySettingsError} onRetry={() => void agencySettings.refetch()} /> : null}
          {agencySettings.isSuccess ? (
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-sm text-muted-foreground">Agency name</dt><dd>{agencySettings.data.name}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Timezone</dt><dd>{agencySettings.data.timezone}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Operations email</dt><dd>{agencySettings.data.opsEmail ?? '—'}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Timesheet period</dt><dd>{agencySettings.data.timesheetPeriod}</dd></div>
            </dl>
          ) : null}
          {isOwner && canEnd ? <Button variant="destructive" onClick={() => setConfirmEnd(true)}>End support session</Button> : null}
        </section>
      ) : (
        <Alert tone={detail.status === 'active' ? 'error' : 'success'}>
          {detail.status !== 'active'
            ? `This support session is ${detail.status}. It cannot be resumed or extended.`
            : !isOwner
              ? 'This session belongs to another operator, so it cannot be used for agency access.'
              : 'You do not have permission to use support access for this session.'}
        </Alert>
      )}

      <Dialog
        title="End support session?"
        description="Agency access will stop immediately. This session cannot be reopened."
        open={confirmEnd}
        onOpenChange={setConfirmEnd}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmEnd(false)}>Keep session active</Button>
          <Button variant="destructive" loading={end.isPending} onClick={() => end.mutate()}>End session</Button>
        </div>
      </Dialog>
      {!isOwner ? <Button variant="outline" onClick={() => router.push('/support-sessions')}>Return to sessions</Button> : null}
    </div>
  );
}
