'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, LoadingState, TextField } from '@parocare/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { auth } from '@/lib/session';

import { AuthCard } from './auth-card';
import { activateSchema } from './schemas';
import { useLinkToken } from './use-link-token';

type Invitation = { email: string; name: string; agencyName: string };
type Values = z.infer<typeof activateSchema>;

function ActivateForm({ token, invitation }: { token: string; invitation: Invitation }) {
  const router = useRouter();
  const form = useForm<Values>({
    resolver: zodResolver(activateSchema),
    defaultValues: { name: invitation.name },
  });
  const activate = useMutation({
    mutationFn: ({ name, password }: Values) =>
      auth.signIn('invitations/accept', { token, name, password }),
    onSuccess: () => router.replace('/'),
  });
  const { errors } = form.formState;

  return (
    <AuthCard
      title="Accept invitation"
      description={`${invitation.agencyName} · ${invitation.email}`}
    >
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={form.handleSubmit((values) => activate.mutate(values))}
      >
        {activate.error ? <Alert>{activate.error.message}</Alert> : null}
        <TextField
          label="Full name"
          autoComplete="name"
          error={errors.name?.message}
          {...form.register('name')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 12 characters"
          error={errors.password?.message}
          {...form.register('password')}
        />
        <TextField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...form.register('confirm')}
        />
        <Button type="submit" loading={activate.isPending}>
          Activate account
        </Button>
      </form>
    </AuthCard>
  );
}

export function AcceptInviteForm() {
  const token = useLinkToken();
  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => auth.call<Invitation>('invitations/preview', { token }),
    enabled: Boolean(token),
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (token === null || invitation.isError) {
    return (
      <AuthCard title="Accept invitation">
        <Alert>
          {invitation.error?.message ?? 'This link is incomplete.'} Ask your administrator to send a
          new invitation.
        </Alert>
        <Link href="/login" className="text-primary underline">
          Back to sign in
        </Link>
      </AuthCard>
    );
  }
  if (!token || !invitation.data) {
    return <LoadingState label="Checking your invitation" />;
  }
  return <ActivateForm token={token} invitation={invitation.data} />;
}
