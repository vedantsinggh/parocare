'use client';

import { useSession } from '@parocare/auth';
import { AppShell } from '@parocare/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { adminNav } from './nav';

export function Shell({ children }: { children: ReactNode }) {
  const { permissions } = useSession();
  const items = adminNav.filter((item) => permissions.includes(item.permission));
  return (
    <AppShell product="Parocare Admin" items={items} currentPath={usePathname()} link={Link}>
      {children}
    </AppShell>
  );
}
