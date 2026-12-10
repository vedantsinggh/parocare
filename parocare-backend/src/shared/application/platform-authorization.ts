import { hasPermission, PlatformPermission } from '../auth/permissions.js';
import { AuthorizationError } from '../errors/domain-error.js';
import type { OperatorPrincipal } from '../http/actor.js';

type LeafValues<T> = T extends string ? T : T extends object ? LeafValues<T[keyof T]> : never;

export type PlatformPermissionName = LeafValues<typeof PlatformPermission>;

export function authorizePlatform(
  operator: OperatorPrincipal,
  permission: PlatformPermissionName,
): void {
  if (!hasPermission(operator.permissions, permission)) {
    throw new AuthorizationError(permission);
  }
}
