'use client';

import { useSession } from '@parocare/auth';
import { Alert, AppShell, Button, StatusBadge } from '@parocare/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { adminNav } from './nav';
import { authClient } from '@/lib/api';
import { useSupportSession } from '@/features/platform/supportSessions/support-session-context';

export function Shell({ children }: { children: ReactNode }) {
  const { permissions } = useSession();
  const { activeSession, restoreError, restore } = useSupportSession();
  const items = adminNav.filter((item) => permissions.includes(item.permission));
  return (
    <AppShell
      product="Parocare Admin"
      items={items}
      currentPath={usePathname()}
      link={Link}
      headerEnd={
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground sm:inline">Platform operator</span>
          <Button variant="ghost" size="small" onClick={() => void authClient.signOut()}>
            Sign out
          </Button>
        </div>
      }
    >
      {restoreError ? (
        <Alert>
          <span className="inline-flex flex-wrap items-center gap-2">
            {restoreError}
            <Button variant="outline" size="small" onClick={() => void restore()}>Retry</Button>
          </span>
        </Alert>
      ) : null}
      {activeSession ? (
        <Alert tone="success">
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone="warning">Read-only support access</StatusBadge>
            <span>Agency {activeSession.tenantId}</span>
            <Link className="underline" href={`/support-sessions/${activeSession.id}`}>
              View session
            </Link>
          </span>
        </Alert>
      ) : null}
      {children}
    </AppShell>
  );
}
