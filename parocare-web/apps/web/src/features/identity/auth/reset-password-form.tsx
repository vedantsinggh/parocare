'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, TextField } from '@parocare/ui';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { auth, sessionStore } from '@/lib/session';

import { AuthCard } from './auth-card';
import { resetSchema } from './schemas';
import { useLinkToken } from './use-link-token';

type Values = z.infer<typeof resetSchema>;

export function ResetPasswordForm() {
  const token = useLinkToken();
  const form = useForm<Values>({ resolver: zodResolver(resetSchema) });
  const reset = useMutation({
    mutationFn: ({ password }: Values) => auth.call('password/reset', { token, password }),
    // The API ended every session, including any in this tab.
    onSuccess: () => sessionStore.getState().clearSession(),
  });
  const { errors } = form.formState;

  return (
    <AuthCard title="Choose a new password">
      {token === null ? <Alert>This link is incomplete. Request a new one.</Alert> : null}
      {reset.isSuccess ? (
        <Alert tone="success">Your password was changed. Sign in with the new one.</Alert>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={form.handleSubmit((values) => reset.mutate(values))}
        >
          {reset.error ? <Alert>{reset.error.message}</Alert> : null}
          <TextField
            label="New password"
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
          <Button type="submit" loading={reset.isPending} disabled={!token}>
            Change password
          </Button>
        </form>
      )}
      <Link href="/login" className="text-center text-primary underline">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
