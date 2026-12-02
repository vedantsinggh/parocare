'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useStore } from 'zustand';

import type { SessionState, SessionStore } from './session-store';

const SessionContext = createContext<SessionStore | null>(null);

type SessionProviderProps = {
  /** Each app passes its own store, so shared components read the right session. */
  store: SessionStore;
  /** Run once after mounting to recover a session from the refresh cookie. */
  restore?: () => Promise<unknown>;
  children: ReactNode;
};

export function SessionProvider({ store, restore, children }: SessionProviderProps) {
  useEffect(() => {
    if (store.getState().status !== 'restoring') {
      return;
    }
    if (restore) {
      void restore();
    } else {
      store.getState().clearSession();
    }
  }, [store, restore]);
  return <SessionContext.Provider value={store}>{children}</SessionContext.Provider>;
}

export function useSessionStore<T>(selector: (state: SessionState) => T): T {
  const store = useContext(SessionContext);
  if (!store) {
    throw new Error('SessionProvider is missing');
  }
  return useStore(store, selector);
}

export function useSession() {
  const status = useSessionStore((state) => state.status);
  const user = useSessionStore((state) => state.user);
  const permissions = useSessionStore((state) => state.permissions);
  return { status, user, permissions, isAuthenticated: status === 'signedIn' };
}
