'use client';

import { useSession } from '@parocare/auth';
import { AppShell, Button, ErrorState, LoadingState } from '@parocare/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { useUnreadCount } from '@/features/notifications/inbox/api';
import { auth, sessionStore } from '@/lib/session';

import { agencyNav } from './nav';

function retry() {
  sessionStore.getState().setStatus('restoring');
  void auth.restore();
}

/** Signed-in pages. The API still checks every request; this only decides what to show. */
export function Shell({ children }: { children: ReactNode }) {
  const { status, user, permissions } = useSession();
  const unread = useUnreadCount();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signedOut') {
      router.replace(path === '/' ? '/login' : `/login?next=${encodeURIComponent(path)}`);
    }
  }, [status, path, router]);

  if (status === 'unavailable') {
    return (
      <main className="p-8">
        <ErrorState message="Could not reach Parocare." onRetry={retry} />
      </main>
    );
  }
  if (status !== 'signedIn' || !user) {
    return <LoadingState />;
  }
  return (
    <AppShell
      product="Parocare"
      items={agencyNav
        .filter((item) => permissions.includes(item.permission))
        .map((item) =>
          item.href === '/notifications' ? { ...item, badge: unread.data?.unread ?? 0 } : item,
        )}
      currentPath={path}
      link={Link}
      headerEnd={
        <div className="flex items-center gap-3">
          <span className="hidden text-muted-foreground sm:inline">
            {user.name} · {user.agencyName}
          </span>
          <Button variant="ghost" size="small" onClick={() => void auth.signOut()}>
            Sign out
          </Button>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
