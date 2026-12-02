'use client';

import { ApiError } from '@parocare/api';
import { SessionProvider } from '@parocare/auth';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';

import { auth, sessionStore } from '@/lib/session';

/** A 4xx answer will not change on retry. */
function shouldRetry(failures: number, error: Error): boolean {
  const rejected = error instanceof ApiError && error.status !== null && error.status < 500;
  return !rejected && failures < 2;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } }),
  );
  // Cached data belongs to one person; drop it when that person changes.
  useEffect(
    () =>
      sessionStore.subscribe((state, previous) => {
        if (previous.user && state.user?.id !== previous.user.id) {
          queryClient.clear();
        }
      }),
    [queryClient],
  );
  return (
    <SessionProvider store={sessionStore} restore={auth.restore}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster position="bottom-right" />
      </QueryClientProvider>
    </SessionProvider>
  );
}
