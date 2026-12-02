'use client';

import { createStore } from 'zustand/vanilla';

/**
 * restoring: asking the API whether the browser still has a session.
 * unavailable: the API could not be reached, so we do not know.
 */
export type SessionStatus = 'restoring' | 'signedIn' | 'signedOut' | 'unavailable';

export type Profile = {
  id: string;
  email: string;
  name: string;
  permissions: readonly string[];
  tenantId?: string;
  agencyName?: string;
};

export type SessionState = {
  status: SessionStatus;
  /** Held in memory only. A reload gets a new one from the refresh cookie. */
  token: string | null;
  user: Profile | null;
  permissions: readonly string[];
  setSession: (token: string, user: Profile) => void;
  clearSession: () => void;
  setStatus: (status: 'restoring' | 'unavailable') => void;
};

export function createSessionStore() {
  return createStore<SessionState>()((set) => ({
    status: 'restoring',
    token: null,
    user: null,
    permissions: [],
    setSession: (token, user) =>
      set({ status: 'signedIn', token, user, permissions: [...user.permissions] }),
    clearSession: () => set({ status: 'signedOut', token: null, user: null, permissions: [] }),
    setStatus: (status) => set({ status }),
  }));
}

export type SessionStore = ReturnType<typeof createSessionStore>;
