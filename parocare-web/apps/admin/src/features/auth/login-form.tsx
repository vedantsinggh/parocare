'use client';

import { ApiError } from '@parocare/api';
import { useSession } from '@parocare/auth';
import { Alert, Button, PageHeader, TextField } from '@parocare/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { authClient } from '@/lib/api';

export function LoginForm() {
  const { status } = useSession();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'signedIn') router.replace('/agencies');
  }, [router, status]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await authClient.signIn('login', { email, password });
      router.replace('/agencies');
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : 'Could not sign in. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <PageHeader title="Parocare Admin" description="Sign in with your platform operator account." />
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={submit} className="flex flex-col gap-4 rounded-lg border bg-card p-6">
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" loading={submitting}>
          Sign in
        </Button>
      </form>
    </main>
  );
}
