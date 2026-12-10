export type SupportAccess = {
  sessionId: string;
  tenantId: string;
  operatorId: string;
  operatorName: string;
  agencyName: string;
  expiresAt: string;
};

export type SupportAccessState =
  | { status: 'inactive' | 'ended' | 'expired' | 'unavailable'; access: null }
  | { status: 'connecting'; access: null; sessionId: string | null }
  | { status: 'active'; access: SupportAccess };

const STORAGE_KEY = 'parocare.web.supportContext';
const TERMINAL_KEY = 'parocare.web.supportTerminal';
const inactiveState: SupportAccessState = { status: 'inactive', access: null };
let state: SupportAccessState = inactiveState;
const listeners = new Set<() => void>();
let tokenRefreshHandler: (() => Promise<boolean>) | null = null;

export function getSupportAccessState(): SupportAccessState {
  return state;
}

export function subscribeSupportAccess(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish(next: SupportAccessState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function readStoredSupportAccess(): SupportAccess | null {
  if (typeof window === 'undefined') return null;
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (
      typeof value === 'object' && value !== null &&
      'sessionId' in value && typeof value.sessionId === 'string' &&
      'tenantId' in value && typeof value.tenantId === 'string' &&
      'operatorId' in value && typeof value.operatorId === 'string' &&
      'operatorName' in value && typeof value.operatorName === 'string' &&
      'agencyName' in value && typeof value.agencyName === 'string' &&
      'expiresAt' in value && typeof value.expiresAt === 'string'
    ) return value as SupportAccess;
  } catch {
    // Discard invalid browser state; the server still authorizes every request.
  }
  return null;
}

export function hasStoredSupportAccess(): boolean {
  return readStoredSupportAccess() !== null;
}

export function readStoredSupportTerminal(): 'ended' | 'expired' | 'unavailable' | null {
  if (typeof window === 'undefined') return null;
  const value = window.sessionStorage.getItem(TERMINAL_KEY);
  return value === 'ended' || value === 'expired' || value === 'unavailable' ? value : null;
}

export function hasStoredSupportContext(): boolean {
  return hasStoredSupportAccess() || readStoredSupportTerminal() !== null;
}

export function persistSupportAccess(access: SupportAccess): void {
  window.sessionStorage.removeItem(TERMINAL_KEY);
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(access));
}

export function activateSupportAccess(access: SupportAccess): void {
  persistSupportAccess(access);
  publish({ status: 'active', access });
}

export function pauseSupportAccess(): void {
  if (typeof window !== 'undefined') window.sessionStorage.removeItem(TERMINAL_KEY);
  publish({ status: 'unavailable', access: null });
}

export function updateSupportAgencyName(agencyName: string): void {
  if (state.status !== 'active' || state.access.agencyName === agencyName) return;
  activateSupportAccess({ ...state.access, agencyName });
}

export function beginSupportReconnect(sessionId: string | null): void {
  publish({ status: 'connecting', access: null, sessionId });
}

export function endSupportAccess(status: 'ended' | 'expired' | 'unavailable'): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(STORAGE_KEY);
    window.sessionStorage.setItem(TERMINAL_KEY, status);
  }
  publish({ status, access: null });
}

/** Fails closed for the current page while retaining context for validation after reload. */
export function leaveSupportMode(): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(STORAGE_KEY);
    window.sessionStorage.removeItem(TERMINAL_KEY);
  }
  publish(inactiveState);
}

export function getSupportSessionHeaders(): Record<string, string> {
  const sessionId = state.status === 'active'
    ? state.access.sessionId
    : state.status === 'connecting' ? state.sessionId : null;
  return sessionId ? { 'x-support-session-id': sessionId } : {};
}

export function registerSupportTokenRefreshHandler(handler: () => Promise<boolean>): () => void {
  tokenRefreshHandler = handler;
  return () => {
    if (tokenRefreshHandler === handler) tokenRefreshHandler = null;
  };
}

export function requestSupportTokenRefresh(): Promise<boolean> {
  return tokenRefreshHandler?.() ?? Promise.resolve(false);
}
