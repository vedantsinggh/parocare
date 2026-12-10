'use client';

import { ApiError, isTransientRequestFailure } from '@parocare/api';
import { createAuthClient } from '@parocare/auth';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { Permission, listAgencyPermissions } from '@parocare/permissions';

import { API_BASE_URL } from '@/lib/config';
import { api } from '@/lib/api';
import { sessionStore } from '@/lib/session';

import {
  activateSupportAccess,
  beginSupportReconnect,
  endSupportAccess,
  getSupportAccessState,
  hasStoredSupportContext,
  persistSupportAccess,
  pauseSupportAccess,
  readStoredSupportAccess,
  readStoredSupportTerminal,
  registerSupportTokenRefreshHandler,
  subscribeSupportAccess,
  updateSupportAgencyName,
  type SupportAccessState,
} from './access-state';
import { attemptSupportValidation } from './support-validation';

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_APP_URL ?? 'http://localhost:3002';
const ADMIN_ORIGIN = new URL(ADMIN_URL).origin;
const SESSION_ENDED = 'parocare:support:ended';
const ACCESS_REQUEST = 'parocare:support:request';
const ACCESS_GRANT = 'parocare:support:grant';
const TOKEN_REQUEST = 'parocare:support:refresh-request';
const TOKEN_GRANT = 'parocare:support:refresh-grant';
const TOKEN_DENIED = 'parocare:support:refresh-denied';
const HEARTBEAT_MS = 10_000;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const SUPPORT_REQUEST_TIMEOUT_MS = 5_000;
const platformAuth = createAuthClient({
  baseUrl: API_BASE_URL,
  basePath: '/api/platform/v1/auth',
  store: sessionStore,
  refreshTimeoutMs: SUPPORT_REQUEST_TIMEOUT_MS,
});

type Profile = { id: string; email: string; name: string };
type AccessGrant = {
  type: typeof ACCESS_GRANT;
  requestId: string;
  accessToken: string;
  operator: Profile;
  session: { id: string; tenantId: string; operatorId: string; expiresAt: string; status: 'active' };
};

const supportPermissions = [
  ...listAgencyPermissions().filter((permission) => permission.endsWith('.read')),
  Permission.reporting.exports.create,
];

const SupportAccessContext = createContext<SupportAccessState>({ status: 'inactive', access: null });
const serverSupportAccessState = { status: 'inactive', access: null } as const;
const getServerSupportAccessState = () => serverSupportAccessState;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function profileForSupport(operator: Profile, tenantId: string, agencyName: string) {
  return {
    id: operator.id,
    email: operator.email,
    name: operator.name,
    permissions: supportPermissions,
    tenantId,
    agencyName,
  };
}

function finishSupport(
  queryClient: ReturnType<typeof useQueryClient>,
  status: 'ended' | 'expired' | 'unavailable',
) {
  endSupportAccess(status);
  queryClient.clear();
  sessionStore.getState().clearSession();
}

function pauseSupport(queryClient: ReturnType<typeof useQueryClient>) {
  pauseSupportAccess();
  queryClient.clear();
  sessionStore.getState().clearSession();
}

async function restorePersistedSupport(
  stored: NonNullable<ReturnType<typeof readStoredSupportAccess>>,
  queryClient: ReturnType<typeof useQueryClient>,
  onReady: () => void,
) {
  if (Date.parse(stored.expiresAt) <= Date.now()) {
    finishSupport(queryClient, 'expired');
    return;
  }
  if ((await platformAuth.restoreResult()) !== 'restored') {
    pauseSupport(queryClient);
    return;
  }
  const { token, user } = sessionStore.getState();
  if (!token || !user || user.id !== stored.operatorId) {
    finishSupport(queryClient, 'ended');
    return;
  }
  sessionStore.getState().setSession(
    token,
    profileForSupport(user, stored.tenantId, stored.agencyName),
  );
  const validation = await attemptSupportValidation(() =>
    api.get<{ name: string }>('/api/v1/agency/settings', {
      signal: AbortSignal.timeout(SUPPORT_REQUEST_TIMEOUT_MS),
    }),
  );
  if (validation.kind === 'transient') {
    pauseSupport(queryClient);
    return;
  }
  if (validation.kind === 'rejected') {
    finishSupport(queryClient, Date.parse(stored.expiresAt) <= Date.now() ? 'expired' : 'ended');
    return;
  }
  const settings = validation.value;
  if (Date.parse(stored.expiresAt) <= Date.now()) {
    finishSupport(queryClient, 'expired');
    return;
  }
  const access = { ...stored, operatorName: user.name, agencyName: settings.name };
  activateSupportAccess(access);
  sessionStore.getState().setSession(token, profileForSupport(user, stored.tenantId, settings.name));
  onReady();
}

export function SupportAccessProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(subscribeSupportAccess, getSupportAccessState, getServerSupportAccessState);
  const queryClient = useQueryClient();
  const router = useRouter();

  const acceptGrant = useCallback(async (grant: AccessGrant) => {
    if (Date.parse(grant.session.expiresAt) <= Date.now()) {
      finishSupport(queryClient, 'expired');
      return;
    }
    if (
      !grant.accessToken ||
      grant.operator.id !== grant.session.operatorId ||
      !grant.session.id ||
      !grant.session.tenantId
    ) {
      finishSupport(queryClient, 'unavailable');
      return;
    }

    const pendingAccess = {
      sessionId: grant.session.id,
      tenantId: grant.session.tenantId,
      operatorId: grant.session.operatorId,
      operatorName: grant.operator.name,
      agencyName: 'Agency',
      expiresAt: grant.session.expiresAt,
    };
    persistSupportAccess(pendingAccess);
    beginSupportReconnect(grant.session.id);
    sessionStore.getState().setSession(
      grant.accessToken,
      profileForSupport(grant.operator, grant.session.tenantId, 'Agency'),
    );
    queryClient.clear();

    const validation = await attemptSupportValidation(() =>
      api.get<{ name: string }>('/api/v1/agency/settings', {
        signal: AbortSignal.timeout(SUPPORT_REQUEST_TIMEOUT_MS),
      }),
    );
    if (validation.kind === 'transient') {
      pauseSupport(queryClient);
      return;
    }
    if (validation.kind === 'rejected') {
      finishSupport(queryClient, Date.parse(grant.session.expiresAt) <= Date.now() ? 'expired' : 'ended');
      return;
    }
    const settings = validation.value;
    const access = { ...pendingAccess, agencyName: settings.name };
    activateSupportAccess(access);
    sessionStore.getState().setSession(
      grant.accessToken,
      profileForSupport(grant.operator, grant.session.tenantId, settings.name),
    );
    if (window.location.pathname === '/support-access') router.replace('/');
  }, [queryClient, router]);

  const requestFreshToken = useCallback(() => {
    const current = getSupportAccessState();
    const opener = window.opener;
    if (current.status !== 'active') return Promise.resolve(false);
    if (!opener) {
      return platformAuth.restoreResult().then((restored) => {
        const operator = sessionStore.getState().user;
        const token = sessionStore.getState().token;
        if (restored !== 'restored') {
          pauseSupport(queryClient);
          return false;
        }
        if (!token || !operator || operator.id !== current.access.operatorId) {
          finishSupport(queryClient, 'ended');
          return false;
        }
        sessionStore.getState().setSession(
          token,
          profileForSupport(operator, current.access.tenantId, current.access.agencyName),
        );
        return true;
      });
    }
    const requestId = crypto.randomUUID();
    return new Promise<boolean>((resolve) => {
      const timeout = window.setTimeout(() => {
        pendingTokenRefreshes.delete(requestId);
        if (getSupportAccessState().status === 'active') pauseSupport(queryClient);
        resolve(false);
      }, HANDSHAKE_TIMEOUT_MS);
      pendingTokenRefreshes.set(requestId, ([token, operator]) => {
        window.clearTimeout(timeout);
        if (!token || !operator || operator.id !== current.access.operatorId) {
          if (getSupportAccessState().status === 'active') pauseSupport(queryClient);
          resolve(false);
          return;
        }
        sessionStore.getState().setSession(
          token,
          profileForSupport(operator, current.access.tenantId, current.access.agencyName),
        );
        resolve(true);
      });
      opener.postMessage({
        type: TOKEN_REQUEST,
        requestId,
        sessionId: current.access.sessionId,
      }, ADMIN_ORIGIN);
    });
  }, [queryClient]);

  useEffect(() => registerSupportTokenRefreshHandler(requestFreshToken), [requestFreshToken]);

  useEffect(() => {
    function onMessage(event: MessageEvent<unknown>) {
      if (event.origin !== ADMIN_ORIGIN || event.source !== window.opener || !isObject(event.data)) return;
      const data = event.data;
      if (data.type === ACCESS_GRANT && typeof data.requestId === 'string' && data.requestId === pendingAccessRequest) {
        pendingAccessRequest = null;
        if (isValidGrant(data)) void acceptGrant(data);
        else finishSupport(queryClient, 'unavailable');
        return;
      }
      if ((data.type === TOKEN_GRANT || data.type === TOKEN_DENIED) && typeof data.requestId === 'string') {
        const resolve = pendingTokenRefreshes.get(data.requestId);
        if (!resolve) return;
        pendingTokenRefreshes.delete(data.requestId);
        resolve(
          data.type === TOKEN_GRANT && typeof data.accessToken === 'string' && isProfile(data.operator)
            ? [data.accessToken, data.operator]
            : [null, null],
        );
        return;
      }
      const current = getSupportAccessState();
      if (
        data.type === SESSION_ENDED &&
        typeof data.sessionId === 'string' &&
        current.status === 'active' &&
        current.access.sessionId === data.sessionId
      ) {
        finishSupport(queryClient, data.reason === 'expired' ? 'expired' : 'ended');
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [acceptGrant, queryClient]);

  useEffect(() => {
    const terminal = readStoredSupportTerminal();
    if (terminal) {
      endSupportAccess(terminal);
      queryClient.clear();
      sessionStore.getState().clearSession();
      return;
    }
    const stored = readStoredSupportAccess();
    if (window.location.pathname !== '/support-access' && !stored) return;
    if (getSupportAccessState().status === 'active') return;
    beginSupportReconnect(stored?.sessionId ?? null);
    if (!window.opener) {
      if (!stored) finishSupport(queryClient, 'unavailable');
      else void restorePersistedSupport(stored, queryClient, () => {
        if (window.location.pathname === '/support-access') router.replace('/');
      });
      return;
    }
    const requestId = crypto.randomUUID();
    pendingAccessRequest = requestId;
    window.opener.postMessage({
      type: ACCESS_REQUEST,
      requestId,
      ...(stored ? { sessionId: stored.sessionId } : {}),
    }, ADMIN_ORIGIN);
    const timeout = window.setTimeout(() => {
      if (pendingAccessRequest === requestId) {
        pendingAccessRequest = null;
        if (stored) {
          void restorePersistedSupport(stored, queryClient, () => {
            if (window.location.pathname === '/support-access') router.replace('/');
          });
        } else {
          finishSupport(queryClient, 'unavailable');
        }
      }
    }, HANDSHAKE_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [queryClient, router]);

  useEffect(() => {
    if (state.status !== 'active') return;
    let checking = false;
    const expiresAt = Date.parse(state.access.expiresAt);
    const expire = window.setTimeout(
      () => finishSupport(queryClient, 'expired'),
      Math.max(0, expiresAt - Date.now()),
    );
    const heartbeat = window.setInterval(async () => {
      if (checking) return;
      if (Date.now() >= expiresAt) {
        finishSupport(queryClient, 'expired');
        return;
      }
      checking = true;
      try {
        const settings = await api.get<{ name: string }>('/api/v1/agency/settings', {
          signal: AbortSignal.timeout(SUPPORT_REQUEST_TIMEOUT_MS),
        });
        updateSupportAgencyName(settings.name);
      } catch (error) {
        if (getSupportAccessState().status !== 'active' || isTransientRequestFailure(error)) return;
        if (error instanceof ApiError && error.status !== null && error.status >= 400 && error.status < 500) {
          finishSupport(queryClient, Date.now() >= expiresAt ? 'expired' : 'ended');
        }
      } finally {
        checking = false;
      }
    }, HEARTBEAT_MS);
    return () => {
      window.clearTimeout(expire);
      window.clearInterval(heartbeat);
    };
  }, [queryClient, state]);

  const value = useMemo(() => state, [state]);
  return <SupportAccessContext.Provider value={value}>{children}</SupportAccessContext.Provider>;
}

let pendingAccessRequest: string | null = null;
const pendingTokenRefreshes = new Map<
  string,
  (result: readonly [string | null, Profile | null]) => void
>();

function isProfile(value: unknown): value is Profile {
  return isObject(value) && typeof value.id === 'string' && typeof value.email === 'string' &&
    typeof value.name === 'string';
}

function isValidGrant(value: Record<string, unknown>): value is AccessGrant {
  return value.type === ACCESS_GRANT && typeof value.accessToken === 'string' &&
    typeof value.requestId === 'string' && isProfile(value.operator) && isObject(value.session) &&
    typeof value.session.id === 'string' && typeof value.session.tenantId === 'string' &&
    typeof value.session.operatorId === 'string' && typeof value.session.expiresAt === 'string' &&
    value.session.status === 'active';
}

export function useSupportAccess(): SupportAccessState {
  return useContext(SupportAccessContext);
}

export function supportAccessExistsInSessionStorage(): boolean {
  return hasStoredSupportContext();
}
