import { PlatformPermission } from '@parocare/permissions/platform';
import { Building2, LifeBuoy, type LucideIcon } from 'lucide-react';

type Entry = { href: string; label: string; icon: LucideIcon; permission: string };

/** Navigation entries for the Parocare admin portal. */
export const adminNav: readonly Entry[] = [
  {
    href: '/agencies',
    label: 'Agencies',
    icon: Building2,
    permission: PlatformPermission.agencies.read,
  },
  {
    href: '/support-sessions',
    label: 'Support sessions',
    icon: LifeBuoy,
    permission: PlatformPermission.supportSessions.read,
  },
];
