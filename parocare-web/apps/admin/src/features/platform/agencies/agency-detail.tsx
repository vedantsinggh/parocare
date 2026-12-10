'use client';

import { ApiError } from '@parocare/api';
import { useCan } from '@parocare/permissions/platform';
import { PlatformPermission } from '@parocare/permissions/platform';
import { Alert, Button, Dialog, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge, TextAreaField } from '@parocare/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { agenciesApi } from './api';
import { useSupportSession } from '../supportSessions/support-session-context';
import { supportSessionsApi } from '../supportSessions/api';

export function AgencyDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canRead = useCan(PlatformPermission.agencies.read);
  const canActivate = useCan(PlatformPermission.agencies.activate);
  const canSuspend = useCan(PlatformPermission.agencies.suspend);
  const canStartSupport = useCan(PlatformPermission.supportSessions.start);
  const { setActiveSession } = useSupportSession();
  const [confirmAction, setConfirmAction] = useState<'activate' | 'suspend' | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [justification, setJustification] = useState('');
  const agency = useQuery({ queryKey: ['platform-agency', id], queryFn: () => agenciesApi.get(id), enabled: canRead });
  const transition = useMutation({
    mutationFn: (action: 'activate' | 'suspend') => agenciesApi.transition(id, action, agency.data?.version ?? 0),
    onSuccess: async () => {
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['platform-agency', id] }),
        queryClient.invalidateQueries({ queryKey: ['platform-agencies'] }),
      ]);
    },
  });
  const startSession = useMutation({
    mutationFn: () => supportSessionsApi.start(id, justification.trim()),
    onSuccess: (session) => {
      setActiveSession(session);
      setStartOpen(false);
      setJustification('');
      router.push(`/support-sessions/${session.id}`);
    },
  });

  if (!canRead) return <EmptyState title="You don’t have agency directory access" />;
  if (agency.isPending) return <LoadingState label="Loading agency" />;
  if (agency.isError) {
    return <ErrorState message={agency.error instanceof ApiError ? agency.error.message : 'Could not load this agency.'} onRetry={() => void agency.refetch()} />;
  }

  const record = agency.data;
  const actionError = transition.error ?? startSession.error;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={record.name}
        description="Agency details and platform actions."
        action={<Button variant="outline" asChild><Link href="/agencies">Back to agencies</Link></Button>}
      />
      {actionError ? <Alert>{actionError instanceof ApiError ? actionError.message : 'The action could not be completed.'}</Alert> : null}
      <section className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2">
        <div><p className="text-sm text-muted-foreground">Status</p><StatusBadge tone={record.status === 'active' ? 'success' : 'warning'}>{record.status}</StatusBadge></div>
        <div><p className="text-sm text-muted-foreground">Agency ID</p><p className="font-mono text-sm">{record.id}</p></div>
        <div><p className="text-sm text-muted-foreground">Created</p><p>{new Date(record.createdAt).toLocaleString()}</p></div>
        <div><p className="text-sm text-muted-foreground">Last updated</p><p>{new Date(record.updatedAt).toLocaleString()}</p></div>
      </section>
      <section className="flex flex-wrap gap-3">
        {record.status === 'active' && canSuspend ? <Button variant="destructive" onClick={() => setConfirmAction('suspend')}>Suspend agency</Button> : null}
        {record.status === 'suspended' && canActivate ? <Button onClick={() => setConfirmAction('activate')}>Activate agency</Button> : null}
        {canStartSupport ? <Button variant="secondary" onClick={() => setStartOpen(true)}>Start support session</Button> : null}
      </section>

      <Dialog
        title={`${confirmAction === 'suspend' ? 'Suspend' : 'Activate'} ${record.name}?`}
        description={confirmAction === 'suspend' ? 'Agency users will no longer be able to access the agency.' : 'Agency users will regain access to the agency.'}
        open={confirmAction !== null}
        onOpenChange={(open) => { if (!open) setConfirmAction(null); }}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmAction(null)}>Cancel</Button>
          <Button
            variant={confirmAction === 'suspend' ? 'destructive' : 'primary'}
            loading={transition.isPending}
            onClick={() => { if (confirmAction) transition.mutate(confirmAction); }}
          >
            Confirm {confirmAction}
          </Button>
        </div>
      </Dialog>

      <Dialog
        title={`Start support for ${record.name}`}
        description="Support access lasts 60 minutes and is read-only. Your reason is recorded with the session."
        open={startOpen}
        onOpenChange={(open) => { setStartOpen(open); if (!open) startSession.reset(); }}
      >
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); startSession.mutate(); }}>
          <TextAreaField label="Justification" required maxLength={1000} value={justification} onChange={(event) => setJustification(event.target.value)} />
          {startSession.error ? <Alert>{startSession.error instanceof ApiError ? startSession.error.message : 'Could not start support session.'}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStartOpen(false)}>Cancel</Button>
            <Button type="submit" loading={startSession.isPending} disabled={!justification.trim()}>Start read-only session</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
