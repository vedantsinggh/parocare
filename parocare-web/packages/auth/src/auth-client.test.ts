import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAuthClient } from './auth-client';
import { createSessionStore } from './session-store';

const meta = { timestamp: '2026-01-31T00:00:00.000Z', requestId: 'req-1' };
const profile = { id: '1', email: 'a@x.test', name: 'A', permissions: ['clients.records.read'] };

function setup(respond: () => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(respond);
  vi.stubGlobal('fetch', fetchMock);
  const store = createSessionStore();
  const auth = createAuthClient({ baseUrl: 'http://api.test', basePath: '/auth', store });
  return { auth, store, fetchMock };
}

const signedIn = async () =>
  Response.json({ success: true, data: { accessToken: 't', profile }, message: '', meta });

const refused = async () =>
  Response.json(
    { success: false, error: { code: 'UNAUTHENTICATED', message: 'No' }, meta },
    { status: 401 },
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('auth client', () => {
  it('restores a session once for concurrent callers, sending the cookie', async () => {
    const { auth, store, fetchMock } = setup(signedIn);

    const results = await Promise.all([auth.restore(), auth.restore()]);

    expect(results).toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('include');
    expect(store.getState()).toMatchObject({ status: 'signedIn', token: 't' });
  });

  it('signs out when the API refuses the cookie', async () => {
    const { auth, store } = setup(refused);

    expect(await auth.restore()).toBe(false);
    expect(store.getState().status).toBe('signedOut');
  });

  it('does not treat an unreachable API as signed out', async () => {
    const { auth, store } = setup(async () => {
      throw new TypeError('offline');
    });

    expect(await auth.restore()).toBe(false);
    expect(store.getState().status).toBe('unavailable');
  });

  it('aborts refresh at its configured deadline without rejecting the persisted login', async () => {
    let requestSignal: AbortSignal | undefined;
    const fetchMock = vi.fn<typeof fetch>((_input, init) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        reject(new Error('Expected the configured refresh deadline signal'));
        return;
      }
      requestSignal = signal;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const store = createSessionStore();
    const auth = createAuthClient({
      baseUrl: 'http://api.test',
      basePath: '/auth',
      store,
      refreshTimeoutMs: 10,
    });
    store.getState().setSession('existing-token', profile);

    await expect(auth.restoreResult()).resolves.toBe('unavailable');

    expect(requestSignal?.aborted).toBe(true);
    expect(store.getState()).toMatchObject({ status: 'signedIn', token: 'existing-token' });
  });

  it('surfaces a transient refresh failure distinctly for an unauthorized API request', async () => {
    const { auth } = setup(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(auth.restoreForRequest()).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: null });
  });

  it('clears the session even if the sign-out call fails', async () => {
    const { auth, store } = setup(refused);
    store.getState().setSession('t', profile);

    await expect(auth.signOut()).rejects.toThrow();
    expect(store.getState()).toMatchObject({ status: 'signedOut', token: null });
  });
});
