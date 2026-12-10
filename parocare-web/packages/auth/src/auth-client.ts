import { ApiError, createApiClient } from '@parocare/api';

import type { Profile, SessionStore } from './session-store';

export type AuthClientOptions = {
  baseUrl: string;
  /** For example /api/v1/auth */
  basePath: string;
  store: SessionStore;
  /** Bounds the refresh-cookie request. Omit for clients that do not need a deadline. */
  refreshTimeoutMs?: number;
};

export type AuthRestoreResult = 'restored' | 'rejected' | 'unavailable';

type SignedIn = { accessToken: string; profile: Profile };

/** Serializes refreshes across tabs, so they do not spend the same cookie at once. */
function exclusively<T>(name: string, work: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    return work();
  }
  return navigator.locks.request(name, work) as Promise<T>;
}

export function createAuthClient({ baseUrl, basePath, store, refreshTimeoutMs }: AuthClientOptions) {
  const client = createApiClient({ baseUrl, getToken: () => null, credentials: 'include' });
  let restoring: Promise<AuthRestoreResult> | null = null;

  const accept = ({ accessToken, profile }: SignedIn) =>
    store.getState().setSession(accessToken, profile);

  function restoreResult(): Promise<AuthRestoreResult> {
    restoring ??= exclusively(`parocare:refresh:${basePath}`, refresh).finally(() => {
      restoring = null;
    });
    return restoring;
  }

  async function refresh(): Promise<AuthRestoreResult> {
    try {
      const init = refreshTimeoutMs === undefined
        ? undefined
        : { signal: AbortSignal.timeout(refreshTimeoutMs) };
      accept(await client.post<SignedIn>(`${basePath}/refresh`, undefined, init));
      return 'restored';
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      if (status === 401 || status === 403) {
        store.getState().clearSession();
        return 'rejected';
      } else if (store.getState().status === 'restoring') {
        // A passing fault must not look like being signed out.
        store.getState().setStatus('unavailable');
      }
      return 'unavailable';
    }
  }

  return {
    /** Gets a new access token from the refresh cookie. Concurrent calls share one request. */
    restore(): Promise<boolean> {
      return restoreResult().then((result) => result === 'restored');
    },
    /** Same refresh flow with a result that distinguishes refusal from a temporary fault. */
    restoreResult,
    /** Keeps transient refresh failures distinguishable from a definitive API 401. */
    async restoreForRequest(): Promise<boolean> {
      const result = await restoreResult();
      if (result === 'unavailable') {
        throw new ApiError('NETWORK_ERROR', 'Authentication refresh is temporarily unavailable');
      }
      return result === 'restored';
    },
    /** Calls a route that answers with a new session, such as login. */
    async signIn(route: string, body: unknown): Promise<void> {
      accept(await client.post<SignedIn>(`${basePath}/${route}`, body));
    },
    /** Calls a public auth route that changes no session. */
    call<T>(route: string, body: unknown): Promise<T> {
      return client.post<T>(`${basePath}/${route}`, body);
    },
    async signOut(): Promise<void> {
      try {
        await client.post(`${basePath}/logout`);
      } finally {
        store.getState().clearSession();
      }
    },
  };
}

export type AuthClient = ReturnType<typeof createAuthClient>;
