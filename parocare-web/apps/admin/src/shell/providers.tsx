'use client';

import { ApiError } from '@parocare/api';
import { SessionProvider } from '@parocare/auth';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { SupportSessionProvider } from '@/features/platform/supportSessions/support-session-context';
import { authClient } from '@/lib/api';
import { sessionStore } from '@/lib/session';

/** A 4xx answer will not change on retry. */
function shouldRetry(failures: number, error: Error): boolean {
  const rejected = error instanceof ApiError && error.status !== null && error.status < 500;
  return !rejected && failures < 2;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } }),
  );
  return (
    <SessionProvider store={sessionStore} restore={authClient.restore}>
      <QueryClientProvider client={queryClient}>
        <SupportSessionProvider>{children}</SupportSessionProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}
