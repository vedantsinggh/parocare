'use client';

import { ApiError } from '@parocare/api';
import { useCan } from '@parocare/permissions/platform';
import { PlatformPermission } from '@parocare/permissions/platform';
import { Alert, Button, EmptyState, PageHeader, TextField } from '@parocare/ui';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { agenciesApi } from './api';

export function AgencyCreateForm() {
  const canCreate = useCan(PlatformPermission.agencies.create);
  const router = useRouter();
  const [agencyName, setAgencyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const create = useMutation({ mutationFn: () => agenciesApi.create({ agencyName: agencyName.trim(), ownerName: ownerName.trim(), ownerEmail: ownerEmail.trim() }) });

  if (!canCreate) return <EmptyState title="You don’t have permission to create agencies" />;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate(undefined, {
      onSuccess: (result) => router.push(`/agencies/${result.agencyId}?created=1`),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Create agency" description="Create the agency and queue its owner invitation." />
      {create.error ? <Alert>{create.error instanceof ApiError ? create.error.message : 'Could not create the agency.'}</Alert> : null}
      {create.data ? (
        <Alert tone="success">Agency created. Owner invitation status: {create.data.ownerInvitationStatus}.</Alert>
      ) : null}
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-4 rounded-lg border bg-card p-6">
        <TextField label="Agency name" required maxLength={200} value={agencyName} onChange={(event) => setAgencyName(event.target.value)} />
        <TextField label="Owner name" required maxLength={200} value={ownerName} onChange={(event) => setOwnerName(event.target.value)} />
        <TextField label="Owner email" type="email" required maxLength={320} value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} />
        <p className="text-sm text-muted-foreground">The backend sends the owner invitation after agency creation. No tenant or operator identifiers are entered here.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link href="/agencies">Cancel</Link></Button>
          <Button type="submit" loading={create.isPending} disabled={!agencyName.trim() || !ownerName.trim() || !ownerEmail.trim()}>
            Create agency and invite owner
          </Button>
        </div>
      </form>
    </div>
  );
}
