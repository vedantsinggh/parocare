'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, TextField } from '@parocare/ui';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { auth } from '@/lib/session';

import { AuthCard } from './auth-card';
import { forgotSchema } from './schemas';

type Values = z.infer<typeof forgotSchema>;

export function ForgotPasswordForm() {
  const form = useForm<Values>({ resolver: zodResolver(forgotSchema) });
  const send = useMutation({
    mutationFn: (values: Values) => auth.call('password/forgot', values),
  });

  return (
    <AuthCard title="Reset password" description="We will email you a link">
      {send.isSuccess ? (
        <Alert tone="success">If the email has an account, a reset link is on its way.</Alert>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={form.handleSubmit((values) => send.mutate(values))}
        >
          {send.error ? <Alert>{send.error.message}</Alert> : null}
          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <Button type="submit" loading={send.isPending}>
            Send reset link
          </Button>
        </form>
      )}
      <Link href="/login" className="text-center text-primary underline">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
