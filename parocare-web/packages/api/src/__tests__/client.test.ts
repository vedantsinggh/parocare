import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '../client';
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
});
