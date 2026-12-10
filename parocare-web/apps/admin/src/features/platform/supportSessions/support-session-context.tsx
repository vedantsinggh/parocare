'use client';

import { ApiError } from '@parocare/api';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSession } from '@parocare/auth';

import { authClient } from '@/lib/api';
import { sessionStore } from '@/lib/session';

import { supportSessionsApi } from './api';
import type { SupportSession } from './types';

const STORAGE_KEY = 'parocare.admin.activeSupportSessionId';
const AGENCY_URL = process.env.NEXT_PUBLIC_AGENCY_APP_URL ?? 'http://localhost:3001';
const AGENCY_ENTRY_URL = new URL('/support-access', AGENCY_URL).href;
const AGENCY_ORIGIN = new URL(AGENCY_URL).origin;
const ACCESS_REQUEST = 'parocare:support:request';
const ACCESS_GRANT = 'parocare:support:grant';
const TOKEN_REQUEST = 'parocare:support:refresh-request';
const TOKEN_GRANT = 'parocare:support:refresh-grant';
const TOKEN_DENIED = 'parocare:support:refresh-denied';
const SESSION_ENDED = 'parocare:support:ended';
const SUPPORT_LOOKUP_TIMEOUT_MS = 5_000;

type OperatorProfile = { id: string; email: string; name: string; permissions: readonly string[] };
type OperatorIdentity = Pick<OperatorProfile, 'id' | 'email' | 'name'>;
type HandoffMessage = {
  type: typeof ACCESS_REQUEST | typeof TOKEN_REQUEST;
  requestId: string;
  sessionId?: string;
};

type SupportSessionContextValue = {
  activeSession: SupportSession | null;
  restoring: boolean;
  restoreError: string | null;
  setActiveSession: (session: SupportSession) => void;
  clearActiveSession: () => void;
  restore: () => Promise<void>;
  openAgencyAccess: (session: SupportSession) => boolean;
  notifyAgencySessionEnded: (sessionId: string) => void;
};

type GrantResult =
  | { kind: 'grant'; session: SupportSession; operator: OperatorProfile; accessToken: string }
  | { kind: 'ended' | 'expired' | 'denied' | 'unavailable' };

const SupportSessionContext = createContext<SupportSessionContextValue | null>(null);

export function SupportSessionProvider({ children }: { children: ReactNode }) {
  const { status, user } = useSession();
  const [activeSession, setActiveSessionState] = useState<SupportSession | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const supportWindows = useRef(new Map<Window, string>());

  const clearActiveSession = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
    setActiveSessionState(null);
    setRestoreError(null);
    setRestoring(false);
  }, []);

  const setActiveSession = useCallback((session: SupportSession) => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(STORAGE_KEY, session.id);
    }
    setActiveSessionState(session.status === 'active' ? session : null);
    setRestoreError(null);
    setRestoring(false);
  }, []);

  const openAgencyAccess = useCallback((session: SupportSession) => {
    if (
      typeof window === 'undefined' ||
      status !== 'signedIn' ||
      !user ||
      user.id !== session.operatorId ||
      session.status !== 'active' ||
      Date.parse(session.expiresAt) <= Date.now()
    ) return false;
    const target = window.open(AGENCY_ENTRY_URL, '_blank');
    if (!target) return false;
    supportWindows.current.set(target, session.id);
    return true;
  }, [status, user]);

  const notifyAgencySessionEnded = useCallback((sessionId: string) => {
    for (const [target, targetSessionId] of supportWindows.current) {
      if (target.closed) {
        supportWindows.current.delete(target);
        continue;
      }
      if (targetSessionId === sessionId) {
        target.postMessage({ type: SESSION_ENDED, sessionId }, AGENCY_ORIGIN);
        supportWindows.current.delete(target);
      }
    }
  }, []);

  useEffect(() => {
    async function loadGrant(sessionId: string) {
      let session = await supportSessionsApi.get(sessionId, AbortSignal.timeout(SUPPORT_LOOKUP_TIMEOUT_MS));
      if (session.status !== 'active') return { kind: session.status } satisfies GrantResult;
      if (!sessionStore.getState().token && (await authClient.restoreResult()) !== 'restored') {
        return { kind: 'unavailable' } satisfies GrantResult;
      }
      const operator = sessionStore.getState().user as OperatorProfile | null;
      const accessToken = sessionStore.getState().token;
      if (!operator || !accessToken) return { kind: 'unavailable' } satisfies GrantResult;
      if (operator.id !== session.operatorId) return { kind: 'denied' } satisfies GrantResult;
      // Refresh the persisted lifecycle after any access-token renewal before handoff.
      session = await supportSessionsApi.get(sessionId, AbortSignal.timeout(SUPPORT_LOOKUP_TIMEOUT_MS));
      if (session.status !== 'active') return { kind: session.status } satisfies GrantResult;
      if (session.operatorId !== operator.id) return { kind: 'denied' } satisfies GrantResult;
      return { kind: 'grant', session, operator, accessToken } satisfies GrantResult;
    }

    async function sendAccess(source: Window, requestId: string, sessionId: string) {
      try {
        const grant = await loadGrant(sessionId);
        if (grant.kind !== 'grant') {
          if (grant.kind === 'expired' || grant.kind === 'ended' || grant.kind === 'denied') {
            source.postMessage({
              type: SESSION_ENDED,
              sessionId,
              reason: grant.kind === 'expired' ? 'expired' : 'ended',
            }, AGENCY_ORIGIN);
          }
          return;
        }
        supportWindows.current.set(source, grant.session.id);
        source.postMessage({
          type: ACCESS_GRANT,
          requestId,
          accessToken: grant.accessToken,
          operator: {
            id: grant.operator.id,
            email: grant.operator.email,
            name: grant.operator.name,
          } satisfies OperatorIdentity,
          session: {
            id: grant.session.id,
            tenantId: grant.session.tenantId,
            operatorId: grant.session.operatorId,
            expiresAt: grant.session.expiresAt,
            status: grant.session.status,
          },
        }, AGENCY_ORIGIN);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          source.postMessage({ type: SESSION_ENDED, sessionId, reason: 'ended' }, AGENCY_ORIGIN);
        }
      }
    }

    async function onMessage(event: MessageEvent<unknown>) {
      if (event.origin !== AGENCY_ORIGIN || !event.source || !('closed' in event.source)) return;
      if (typeof event.data !== 'object' || event.data === null) return;
      const message = event.data as Partial<HandoffMessage>;
      if (typeof message.requestId !== 'string') return;
      const source = event.source as Window;
      const knownSession = supportWindows.current.get(source);
      const sessionId = message.sessionId ?? knownSession;
      if (!sessionId) return;

      if (message.type === ACCESS_REQUEST) {
        await sendAccess(source, message.requestId, sessionId);
        return;
      }
      if (message.type === TOKEN_REQUEST && message.sessionId === sessionId) {
        try {
          if ((await authClient.restoreResult()) !== 'restored') {
            source.postMessage({ type: TOKEN_DENIED, requestId: message.requestId }, AGENCY_ORIGIN);
            return;
          }
          const grant = await loadGrant(sessionId);
          if (grant.kind === 'grant') {
            supportWindows.current.set(source, grant.session.id);
            source.postMessage({
              type: TOKEN_GRANT,
              requestId: message.requestId,
              accessToken: grant.accessToken,
              operator: {
                id: grant.operator.id,
                email: grant.operator.email,
                name: grant.operator.name,
              } satisfies OperatorIdentity,
            }, AGENCY_ORIGIN);
          } else if (grant.kind === 'expired' || grant.kind === 'ended' || grant.kind === 'denied') {
            source.postMessage({
              type: SESSION_ENDED,
              sessionId,
              reason: grant.kind === 'expired' ? 'expired' : 'ended',
            }, AGENCY_ORIGIN);
          } else {
            source.postMessage({ type: TOKEN_DENIED, requestId: message.requestId }, AGENCY_ORIGIN);
          }
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) {
            source.postMessage({ type: SESSION_ENDED, sessionId, reason: 'ended' }, AGENCY_ORIGIN);
            return;
          }
          source.postMessage({ type: TOKEN_DENIED, requestId: message.requestId }, AGENCY_ORIGIN);
        }
      }
    }

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const restore = useCallback(async () => {
    if (status === 'restoring') return;
    if (status !== 'signedIn' || !user) {
      if (status === 'signedOut' && typeof window !== 'undefined') {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
      setActiveSessionState(null);
      setRestoreError(status === 'unavailable' ? 'Could not restore the operator session.' : null);
      setRestoring(false);
      return;
    }

    const id = typeof window === 'undefined' ? null : window.sessionStorage.getItem(STORAGE_KEY);
    if (!id) {
      setActiveSessionState(null);
      setRestoreError(null);
      setRestoring(false);
      return;
    }

    setRestoring(true);
    setRestoreError(null);
    try {
      const session = await supportSessionsApi.get(id, AbortSignal.timeout(SUPPORT_LOOKUP_TIMEOUT_MS));
      if (session.operatorId !== user.id || session.status !== 'active') {
        window.sessionStorage.removeItem(STORAGE_KEY);
        setActiveSessionState(null);
      } else {
        setActiveSessionState(session);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status !== null && error.status < 500) {
        window.sessionStorage.removeItem(STORAGE_KEY);
        setActiveSessionState(null);
      } else {
        setRestoreError('Could not verify the active support session. Try again.');
      }
    } finally {
      setRestoring(false);
    }
  }, [status, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => void restore(), 0);
    return () => window.clearTimeout(timer);
  }, [restore]);

  useEffect(() => {
    if (!activeSession) return;
    const expiresIn = Date.parse(activeSession.expiresAt) - Date.now();
    if (expiresIn <= 0) {
      const timer = window.setTimeout(() => void restore(), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => void restore(), expiresIn);
    return () => window.clearTimeout(timer);
  }, [activeSession, restore]);

  const value = useMemo(
    () => ({ activeSession, restoring, restoreError, setActiveSession, clearActiveSession, restore, openAgencyAccess, notifyAgencySessionEnded }),
    [activeSession, restoring, restoreError, setActiveSession, clearActiveSession, restore, openAgencyAccess, notifyAgencySessionEnded],
  );

  return <SupportSessionContext.Provider value={value}>{children}</SupportSessionContext.Provider>;
}

export function useSupportSession() {
  const value = useContext(SupportSessionContext);
  if (!value) throw new Error('SupportSessionProvider is missing');
  return value;
}
