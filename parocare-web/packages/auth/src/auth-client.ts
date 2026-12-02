import { ApiError, createApiClient } from '@parocare/api';

import type { Profile, SessionStore } from './session-store';

export type AuthClientOptions = {
  baseUrl: string;
  /** For example /api/v1/auth */
  basePath: string;
  store: SessionStore;
};

type SignedIn = { accessToken: string; profile: Profile };

/** Serializes refreshes across tabs, so they do not spend the same cookie at once. */
function exclusively<T>(name: string, work: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    return work();
  }
  return navigator.locks.request(name, work) as Promise<T>;
}

export function createAuthClient({ baseUrl, basePath, store }: AuthClientOptions) {
  const client = createApiClient({ baseUrl, getToken: () => null, credentials: 'include' });
  let restoring: Promise<boolean> | null = null;

  const accept = ({ accessToken, profile }: SignedIn) =>
    store.getState().setSession(accessToken, profile);

  async function refresh(): Promise<boolean> {
    try {
      accept(await client.post<SignedIn>(`${basePath}/refresh`));
      return true;
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      if (status === 401 || status === 403) {
        store.getState().clearSession();
      } else if (store.getState().status === 'restoring') {
        // A passing fault must not look like being signed out.
        store.getState().setStatus('unavailable');
      }
      return false;
    }
  }

  return {
    /** Gets a new access token from the refresh cookie. Concurrent calls share one request. */
    restore(): Promise<boolean> {
      restoring ??= exclusively(`parocare:refresh:${basePath}`, refresh).finally(() => {
        restoring = null;
      });
      return restoring;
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
