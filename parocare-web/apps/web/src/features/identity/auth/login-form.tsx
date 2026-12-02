'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useSession } from '@parocare/auth';
import { Alert, Button, TextField } from '@parocare/ui';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { auth } from '@/lib/session';

import { AuthCard } from './auth-card';
import { safeNext } from './safe-next';
import { loginSchema } from './schemas';

export function LoginForm() {
  const router = useRouter();
  const { status } = useSession();
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const login = useMutation({
    mutationFn: (values: z.infer<typeof loginSchema>) => auth.signIn('login', values),
  });
  const { errors } = form.formState;

  // Covers both a fresh sign-in and arriving here already signed in.
  useEffect(() => {
    if (status === 'signedIn') {
      router.replace(safeNext(new URLSearchParams(window.location.search).get('next')));
    }
  }, [status, router]);

  return (
    <AuthCard title="Parocare" description="Sign in to your agency workspace">
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={form.handleSubmit((values) => login.mutate(values))}
      >
        {login.error ? <Alert>{login.error.message}</Alert> : null}
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          error={errors.email?.message}
          {...form.register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...form.register('password')}
        />
        <Button type="submit" loading={login.isPending}>
          Sign in
        </Button>
        <Link href="/forgot-password" className="text-center text-primary underline">
          Forgot password?
        </Link>
      </form>
    </AuthCard>
  );
}
