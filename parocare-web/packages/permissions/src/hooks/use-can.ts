'use client';

import { useSessionStore } from '@parocare/auth';

import { hasAllPermissions, hasAnyPermission, hasPermission } from '../check';

export function useCan(permission: string): boolean {
  const permissions = useSessionStore((state) => state.permissions);
  return hasPermission(permissions, permission);
}

export function useCanAny(required: readonly string[]): boolean {
  const permissions = useSessionStore((state) => state.permissions);
  return hasAnyPermission(permissions, required);
}

export function useCanAll(required: readonly string[]): boolean {
  const permissions = useSessionStore((state) => state.permissions);
  return hasAllPermissions(permissions, required);
}
