import { afterEach, describe, expect, it } from 'vitest';

import type { AppDependencies } from '../src/app.js';
import { createHarness, type Harness } from './harness.js';

describe('HTTP', () => {
  let h: Harness | undefined;

  const start = async (overrides: Partial<AppDependencies> = {}) => {
    h = await createHarness(undefined, overrides);
    return h;
  };

  afterEach(async () => {
    await h?.close();
    h = undefined;
  });

  it('serves liveness without a token and readiness from the database check', async () => {
    const { app } = await start({ checkDatabase: async () => false });

    const health = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'trace-1' },
    });
    expect(health.statusCode).toBe(200);
    expect(health.headers['x-request-id']).toBe('trace-1');
    expect(health.json()).toMatchObject({
      success: true,
      data: { status: 'up' },
      meta: { requestId: 'trace-1' },
    });

    const ready = await app.inject({ method: 'GET', url: '/ready' });
    expect(ready.statusCode).toBe(503);
    expect(ready.json().error.code).toBe('NOT_READY');
  });

  it('requires a token everywhere that is not public, unknown paths included', async () => {
    const { app } = await start();

    for (const url of ['/api/v1/me', '/api/v1/identity/accounts', '/api/v1/nothing']) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe('UNAUTHENTICATED');
    }
    const forged = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer not-a-token' },
    });
    expect(forged.statusCode).toBe(401);
  });

  it('rejects fields it does not expect', async () => {
    const { post } = await start();

    const response = await post('/api/v1/auth/login', {
      email: 'ada@example.com',
      password: 'x',
      tenantId: 'nope',
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('limits sign-in attempts', async () => {
    const { post } = await start({ authAttemptsPerMinute: 2 });
    const attempt = () =>
      post('/api/v1/auth/login', { email: 'ada@example.com', password: 'wrong' });

    expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).json().error.code).toBe('RATE_LIMITED');
  });

  it('allows credentialed requests only from the configured apps', async () => {
    const { app } = await start();
    const preflight = (origin: string) =>
      app.inject({
        method: 'OPTIONS',
        url: '/api/v1/auth/login',
        headers: { origin, 'access-control-request-method': 'POST' },
      });

    const allowed = await preflight('http://app.test');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://app.test');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const refused = await preflight('http://evil.test');
    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
  });
});
