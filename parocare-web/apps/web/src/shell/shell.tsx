'use client';

import { useSession } from '@parocare/auth';
import { AppShell, Button, ErrorState, LoadingState } from '@parocare/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { useUnreadCount } from '@/features/notifications/inbox/api';
import { leaveSupportMode } from '@/features/support/access-state';
import { useSupportAccess } from '@/features/support/support-access-provider';
import { auth, sessionStore } from '@/lib/session';

import { agencyNav } from './nav';

function retry() {
  sessionStore.getState().setStatus('restoring');
  void auth.restore();
}

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_APP_URL ?? 'http://localhost:3002';

function ReturnToAdmin() {
  return (
    <Button
      variant="outline"
      size="small"
      onClick={() => {
        if (window.opener && !window.opener.closed) {
          window.opener.focus();
          window.close();
        } else {
          window.location.assign(ADMIN_URL);
        }
      }}
    >
      Return to admin
    </Button>
  );
}

function SupportModeBanner({ agencyName, operatorName, expiresAt }: {
  agencyName: string;
  operatorName: string;
  expiresAt: string;
}) {
  return (
    <aside
      aria-label="Platform support session"
      className="sticky top-0 z-[60] flex flex-wrap items-center justify-between gap-2 border-b border-warning bg-warning p-3 text-sm text-foreground shadow-md"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <strong>PLATFORM SUPPORT · READ-ONLY</strong>
        <span>Operator: {operatorName}</span>
        <span>Agency: {agencyName}</span>
        <span>Expires: {new Date(expiresAt).toLocaleString()}</span>
        <span>Changes are disabled during support access.</span>
      </div>
      <ReturnToAdmin />
    </aside>
  );
}

/** Signed-in pages. The API still checks every request; this only decides what to show. */
export function Shell({ children }: { children: ReactNode }) {
  const { status, user, permissions } = useSession();
  const support = useSupportAccess();
  const unread = useUnreadCount();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signedOut' && !['ended', 'expired', 'unavailable'].includes(support.status)) {
      router.replace(path === '/' ? '/login' : `/login?next=${encodeURIComponent(path)}`);
    }
  }, [status, path, router, support.status]);

  if (support.status === 'ended' || support.status === 'expired' || support.status === 'unavailable') {
    const title = support.status === 'expired'
      ? 'Support session expired'
      : support.status === 'ended' ? 'Support session ended' : 'Support session disconnected';
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6" role="status">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p>Support access has been cleared. No agency data remains visible in this workspace.</p>
        <Button asChild><a href={ADMIN_URL}>Return to Parocare Admin</a></Button>
        <Button
          variant="outline"
          onClick={() => {
            leaveSupportMode();
            router.replace('/login');
          }}
        >
          Sign in as an agency user
        </Button>
      </main>
    );
  }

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
    <>
    {support.status === 'active' ? (
      <SupportModeBanner
        agencyName={support.access.agencyName}
        operatorName={support.access.operatorName}
        expiresAt={support.access.expiresAt}
      />
    ) : null}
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
            {support.status === 'active'
              ? `${support.access.operatorName} · ${support.access.agencyName}`
              : `${user.name} · ${user.agencyName}`}
          </span>
          {support.status !== 'active' ? (
            <Button variant="ghost" size="small" onClick={() => void auth.signOut()}>
              Sign out
            </Button>
          ) : null}
        </div>
      }
    >
      {children}
    </AppShell>
    </>
  );
}
