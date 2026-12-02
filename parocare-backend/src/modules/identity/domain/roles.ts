import { AGENCY_PERMISSIONS, Permission as P } from '../../../shared/auth/permissions.js';

export const ROLE_KEYS = ['owner', 'admin', 'scheduler', 'caregiver'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export type Role = {
  key: RoleKey;
  label: string;
  permissions: readonly string[];
};

const selfService: readonly string[] = [
  P.selfService.schedule.read,
  P.selfService.offers.respond,
  P.selfService.visits.clock,
  P.selfService.notes.create,
  P.selfService.timeOff.create,
];

const office = AGENCY_PERMISSIONS.filter((permission) => !selfService.includes(permission));

function moduleOf(permission: string): string {
  return permission.slice(0, permission.indexOf('.'));
}

const schedulerModules = [
  'clients',
  'caregivers',
  'scheduling',
  'coverage',
  'verification',
  'incidents',
  'reporting',
  'notifications',
];

// Timesheet approval stays with owners and admins until the agency decides who approves.
const scheduler: readonly string[] = [
  ...office.filter(
    (permission) =>
      schedulerModules.includes(moduleOf(permission)) &&
      // Overriding a block stays with owners and admins until agencies decide otherwise.
      permission !== P.scheduling.assignments.override,
  ),
  P.timesheets.periods.read,
  P.timesheets.periods.submit,
  P.timesheets.payables.read,
  P.billing.agreements.read,
  ...Object.values(P.billing.drafts),
  P.agency.settings.read,
];

export const ROLES: Readonly<Record<RoleKey, Role>> = {
  owner: { key: 'owner', label: 'Owner', permissions: office },
  admin: { key: 'admin', label: 'Admin', permissions: office },
  scheduler: { key: 'scheduler', label: 'Scheduler', permissions: scheduler },
  caregiver: {
    key: 'caregiver',
    label: 'Caregiver',
    permissions: [...selfService, ...Object.values(P.notifications.inbox)],
  },
};

/** Everything the roles give, plus the person's own extras. */
export function effectivePermissions(
  roles: readonly RoleKey[],
  extras: readonly string[],
): string[] {
  return [...new Set([...roles.flatMap((key) => ROLES[key].permissions), ...extras])].sort();
}
