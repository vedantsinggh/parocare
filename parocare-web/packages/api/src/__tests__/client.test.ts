import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApiClient, isTransientRequestFailure } from '../client';
import { ApiError } from '../envelope';

const meta = { timestamp: '2026-01-31T00:00:00.000Z', requestId: 'req-1' };
const client = createApiClient({ baseUrl: 'http://api.test/', getToken: () => 'token' });

function respond(body: unknown, status = 200) {
  const fetchMock = vi.fn<typeof fetch>(async () =>
    typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function respondWithPendingBody() {
  let markBodyStarted!: () => void;
  const bodyStarted = new Promise<void>((resolve) => {
    markBodyStarted = resolve;
  });
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) => ({
    ok: true,
    status: 200,
    json: () => {
      markBodyStarted();
      return new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          reject(new Error('Expected request signal'));
        } else if (signal.aborted) {
          reject(signal.reason);
        } else {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }
      });
    },
  } as Response));
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, bodyStarted };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API client', () => {
  it('keeps pagination, builds the query and sends the token', async () => {
    const pagination = { page: 2, pageSize: 1, totalItems: 3 };
    const fetchMock = respond({ success: true, data: [1], message: '', pagination, meta });

    const page = await client.getPage<number>('/items', {
      query: { page: 2, q: 'a b', skip: undefined },
    });

    expect(page).toEqual({ items: [1], pagination });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://api.test/items?page=2&q=a+b');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token' });
  });

  it('sends the idempotency key on writes', async () => {
    const fetchMock = respond({ success: true, data: { id: '1' }, message: '', meta }, 201);

    await client.post('/items', { name: 'a' }, { idempotencyKey: 'key-00000001' });

    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      'Idempotency-Key': 'key-00000001',
    });
  });

  it('adds dynamic support headers and keeps the active session header authoritative', async () => {
    let sessionId: string | null = 'session-1';
    const supportClient = createApiClient({
      baseUrl: 'http://api.test',
      getToken: () => 'operator-token',
      getHeaders: () => sessionId ? { 'x-support-session-id': sessionId } : {},
    });
    const fetchMock = respond({ success: true, data: {}, message: '', meta });

    await supportClient.get('/api/v1/agency/settings', {
      headers: { 'x-support-session-id': 'untrusted-override' },
    });
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: 'Bearer operator-token',
      'x-support-session-id': 'session-1',
    });

    sessionId = null;
    await supportClient.get('/api/v1/agency/settings');
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).has('x-support-session-id')).toBe(false);
  });

  it('turns an error envelope into an ApiError', async () => {
    respond({ success: false, error: { code: 'FORBIDDEN', message: 'No' }, meta }, 403);

    await expect(client.get('/items')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
      requestId: 'req-1',
    });
  });

  it('reports a non JSON response and an unreachable server', async () => {
    respond('<html>Bad gateway</html>', 502);
    await expect(client.get('/items')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 502,
    });

    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const failure = await client.get('/items').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ code: 'NETWORK_ERROR', status: null });
  });

  it('preserves an abort while consuming the response body as a transient failure', async () => {
    const controller = new AbortController();
    const { fetchMock, bodyStarted } = respondWithPendingBody();
    const pending = client.get('/items', { signal: controller.signal });

    await bodyStarted;
    controller.abort();
    const failure = await pending.catch((error: unknown) => error);

    expect(failure).toMatchObject({ name: 'AbortError' });
    expect(isTransientRequestFailure(failure)).toBe(true);
    expect(failure).not.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves a timeout while consuming the response body as a transient failure', async () => {
    const signal = AbortSignal.timeout(10);
    const { fetchMock, bodyStarted } = respondWithPendingBody();
    const pending = client.get('/items', { signal });

    await bodyStarted;
    const failure = await pending.catch((error: unknown) => error);

    expect(failure).toMatchObject({ name: 'TimeoutError' });
    expect(isTransientRequestFailure(failure)).toBe(true);
    expect(failure).not.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('classifies a response stream failure as transient network failure', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => ({
      ok: true,
      status: 200,
      json: async () => { throw new TypeError('Response stream terminated'); },
    } as unknown as Response));
    vi.stubGlobal('fetch', fetchMock);

    const failure = await client.get('/items').catch((error: unknown) => error);

    expect(failure).toMatchObject({ code: 'NETWORK_ERROR', status: null });
    expect(isTransientRequestFailure(failure)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps malformed JSON as an invalid response', async () => {
    respond('{not valid JSON');

    await expect(client.get('/items')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 200,
    });
  });

  it('propagates an aborted request signal as a transient failure', async () => {
    let requestSignal: AbortSignal | undefined;
    const controller = new AbortController();
    const fetchMock = vi.fn<typeof fetch>((_input, init) => new Promise<Response>((_resolve, reject) => {
      requestSignal = init?.signal ?? undefined;
      if (requestSignal?.aborted) reject(requestSignal.reason);
      else requestSignal?.addEventListener('abort', () => reject(requestSignal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const pending = client.get('/items', { signal: controller.signal });

    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(requestSignal).toBe(controller.signal);
    expect(requestSignal?.aborted).toBe(true);
  });

  it('retries once with a new token after a 401', async () => {
    let token = 'old';
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) =>
      (init?.headers as Record<string, string>).Authorization === 'Bearer new'
        ? Response.json({ success: true, data: 1, message: '', meta })
        : Response.json(
            { success: false, error: { code: 'UNAUTHENTICATED', message: 'No' }, meta },
            { status: 401 },
          ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const onUnauthorized = vi.fn(async () => {
      token = 'new';
      return true;
    });
    const renewing = createApiClient({
      baseUrl: 'http://api.test',
      getToken: () => token,
      onUnauthorized,
    });

    await expect(renewing.get('/items')).resolves.toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    token = 'old';
    onUnauthorized.mockResolvedValueOnce(false);
    await expect(renewing.get('/items')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('preserves a transient refresh failure instead of returning the original unauthorized error', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json(
      { success: false, error: { code: 'UNAUTHENTICATED', message: 'No' }, meta },
      { status: 401 },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const transientRefresh = createApiClient({
      baseUrl: 'http://api.test',
      getToken: () => 'token',
      onUnauthorized: async () => {
        throw new ApiError('NETWORK_ERROR', 'Authentication refresh is temporarily unavailable');
      },
    });

    await expect(transientRefresh.get('/items')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: null,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
