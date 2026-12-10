import type { ReactNode } from 'react';

import { Shell } from '@/shell/shell';
import { AuthGate } from '@/shell/auth-gate';

export default function ShellLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <Shell>{children}</Shell>
    </AuthGate>
  );
}
