'use client';

import { useSession } from '@parocare/auth';
import { ErrorState, LoadingState } from '@parocare/ui';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { authClient } from '@/lib/api';
import { sessionStore } from '@/lib/session';

export function AuthGate({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [router, status]);

  if (status === 'unavailable') {
    return (
      <main className="p-8">
        <ErrorState
          message="Could not reach Parocare Admin."
          onRetry={() => {
            sessionStore.getState().setStatus('restoring');
            void authClient.restore();
          }}
        />
      </main>
    );
  }
  if (status !== 'signedIn') return <LoadingState label="Restoring operator session" />;
  return children;
}
