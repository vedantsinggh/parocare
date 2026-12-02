import { StatusBadge, type StatusTone } from '@parocare/ui';

import type { Account } from '../api/accounts';

const statuses: Record<Account['status'], { label: string; tone: StatusTone }> = {
  active: { label: 'Active', tone: 'success' },
  invited: { label: 'Invited', tone: 'warning' },
  deactivated: { label: 'Deactivated', tone: 'neutral' },
};

export function AccountStatus({ status }: { status: Account['status'] }) {
  const { label, tone } = statuses[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

export function roleLabel(role: string): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}
