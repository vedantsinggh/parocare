'use client';

import { Alert, Button, LoadingState } from '@parocare/ui';

import { useSupportAccess } from './support-access-provider';

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_APP_URL ?? 'http://localhost:3002';

export function SupportAccessEntry() {
  const state = useSupportAccess();
  if (state.status === 'active') return <LoadingState label="Opening the agency workspace" />;
  if (state.status === 'connecting' || state.status === 'inactive') {
    return <LoadingState label="Connecting to the platform support session" />;
  }

  const message = state.status === 'expired'
    ? 'This support session expired. Return to the admin portal to start a new session.'
    : state.status === 'ended'
      ? 'This support session ended. Agency access has been cleared.'
      : 'Could not reconnect to the active support session. Return to the admin portal and reopen it.';
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <Alert tone="error">{message}</Alert>
      <Button asChild><a href={ADMIN_URL}>Return to Parocare Admin</a></Button>
    </main>
  );
}
