/**
 * Platform permission entry for apps/admin.
 * apps/web must not import this module (enforced by ESLint).
 */
export { PlatformPermission, listPlatformPermissions } from './catalog';
export { hasPermission } from './check';
export { Can } from './components/can';
export { useCan, useCanAll, useCanAny } from './hooks/use-can';
