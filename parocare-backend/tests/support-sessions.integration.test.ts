import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { and, eq, getTableColumns, getTableName } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditLogTable } from '../src/database/platform.tables.js';
import { supportSessionsTable } from '../src/database/platform.tables.js';
import { agenciesTable } from '../src/database/agencies.table.js';
import { createHarness, engines, PASSWORD, type Harness } from './harness.js';

describe.each(engines)('support sessions on $engine', ({ open }) => {
  let h: Harness;
  let headers: { authorization: string };
  let operatorId: string;

  beforeEach(async () => {
    h = await createHarness(open);
    operatorId = await h.identity.provisioning.createOperator({ email: 'support@session.test', name: 'Support Operator', password: PASSWORD });
    const login = await h.post('/api/platform/v1/auth/login', { email: 'support@session.test', password: PASSWORD });
    headers = { authorization: `Bearer ${login.json().data.accessToken as string}` };
  });
  afterEach(async () => h.close());

  async function agency(label: string): Promise<string> {
    return (await h.identity.provisioning.createAgency({ agencyName: label, ownerEmail: `${label.toLowerCase()}@support.test`, ownerName: 'Agency Owner', password: PASSWORD })).agencyId;
  }
  async function start(agencyId: string, justification = 'Customer requested assistance', requestId = randomUUID()) {
    return h.post(`/api/platform/v1/agencies/${agencyId}/support-sessions`, { justification }, { headers: { ...headers, 'x-request-id': requestId } });
  }

  it('starts for active and suspended agencies with 60-minute expiry and safe attribution', async () => {
    const activeId = await agency('Active Support');
    const suspendedId = await agency('Suspended Support');
    await h.platform.agencyLifecycle.suspend({ operatorId, permissions: ['platform.agencies.suspend'] }, randomUUID(), suspendedId, 1);
    const req = randomUUID();
    for (const agencyId of [activeId, suspendedId]) {
      const response = await start(agencyId, '  Customer requested assistance  ', req);
      expect(response.statusCode).toBe(201);
      const result = response.json().data;
      expect(result).toMatchObject({ tenantId: agencyId, operatorId, justification: 'Customer requested assistance', status: 'active' });
      expect(Date.parse(result.expiresAt) - Date.parse(result.createdAt)).toBe(60 * 60_000);
      expect(Object.keys(result).sort()).toEqual(['createdAt', 'endedAt', 'expiresAt', 'id', 'justification', 'operatorId', 'status', 'tenantId'].sort());
      const [audit] = await h.context.current().select().from(auditLogTable).where(eq(auditLogTable.entityId, result.id));
      expect(audit).toMatchObject({ tenantId: agencyId, actorId: operatorId, action: 'platform.supportSession.started', entityType: 'supportSession', requestId: req });
      expect(JSON.stringify(audit?.details)).not.toContain('Customer requested assistance');
      expect(JSON.stringify(result)).not.toMatch(/token|secret|credential/i);
    }
  });

  it('rejects invalid justifications and unknown agencies', async () => {
    const target = await agency('Validation Support');
    for (const justification of ['', '   ', 'x'.repeat(1001)]) {
      expect((await start(target, justification)).statusCode).toBe(422);
    }
    expect((await h.post(`/api/platform/v1/agencies/${randomUUID()}/support-sessions`, { justification: 'ok', extra: 'no' }, { headers })).statusCode).toBe(422);
    expect((await h.post(`/api/platform/v1/agencies/${target}/support-sessions`, {}, { headers })).statusCode).toBe(422);
    expect((await start(randomUUID())).statusCode).toBe(404);
  });

  it('paginates and filters by agency and derived status, then returns details or 404', async () => {
    const first = await agency('List First');
    const second = await agency('List Second');
    const a = (await start(first)).json().data;
    const b = (await start(first)).json().data;
    const c = (await start(second)).json().data;
    const page = await h.app.inject({ method: 'GET', url: '/api/platform/v1/support-sessions?page=1&limit=2', headers });
    expect(page.statusCode).toBe(200);
    expect(page.json().pagination).toMatchObject({ page: 1, pageSize: 2, totalItems: 3 });
    expect(page.json().data.map((row: { id: string }) => row.id)).toEqual([a.id, b.id, c.id].sort().reverse().slice(0, 2));
    const filtered = await h.app.inject({ method: 'GET', url: `/api/platform/v1/support-sessions?agencyId=${first}&status=active`, headers });
    expect(filtered.json().pagination.totalItems).toBe(2);
    expect((await h.app.inject({ method: 'GET', url: `/api/platform/v1/support-sessions/${a.id}`, headers })).json().data).toMatchObject({ id: a.id, tenantId: first });
    expect((await h.app.inject({ method: 'GET', url: `/api/platform/v1/support-sessions/${randomUUID()}`, headers })).statusCode).toBe(404);
    h.clock.advance(60 * 60_000);
    expect((await h.app.inject({ method: 'GET', url: `/api/platform/v1/support-sessions/${a.id}`, headers })).json().data.status).toBe('expired');
    const expired = await h.app.inject({ method: 'GET', url: '/api/platform/v1/support-sessions?status=expired', headers });
    expect(expired.json().pagination.totalItems).toBe(3);
    const before = await h.context.current().select().from(supportSessionsTable).where(eq(supportSessionsTable.id, a.id));
    expect((await h.post(`/api/platform/v1/support-sessions/${randomUUID()}/end`, undefined, { headers })).statusCode).toBe(404);
    const after = await h.context.current().select().from(supportSessionsTable).where(eq(supportSessionsTable.id, a.id));
    expect(after[0]?.expiresAt).toEqual(before[0]?.expiresAt);
  });

  it('allows only the starting operator to end and audits only once', async () => {
    const target = await agency('End Support');
    const session = (await start(target)).json().data;
    const endRequestId = randomUUID();
    const first = await h.post(`/api/platform/v1/support-sessions/${session.id}/end`, undefined, { headers: { ...headers, 'x-request-id': endRequestId } });
    expect(first.statusCode).toBe(200);
    const countBefore = await h.context.current().select().from(auditLogTable).where(and(eq(auditLogTable.entityId, session.id), eq(auditLogTable.action, 'platform.supportSession.ended')));
    await h.post(`/api/platform/v1/support-sessions/${session.id}/end`, undefined, { headers: { ...headers, 'x-request-id': randomUUID() } });
    const countAfter = await h.context.current().select().from(auditLogTable).where(and(eq(auditLogTable.entityId, session.id), eq(auditLogTable.action, 'platform.supportSession.ended')));
    expect(countBefore).toHaveLength(1);
    expect(countAfter).toHaveLength(1);
    expect(countBefore[0]).toMatchObject({
      tenantId: target,
      actorId: operatorId,
      action: 'platform.supportSession.ended',
      entityType: 'supportSession',
      entityId: session.id,
      requestId: endRequestId,
    });
    const [stored] = await h.context.current().select().from(supportSessionsTable).where(eq(supportSessionsTable.id, session.id));
    expect(stored).toMatchObject({ endedByOperatorId: operatorId, endRequestId });
    const otherId = await h.identity.provisioning.createOperator({ email: 'other@session.test', name: 'Other', password: PASSWORD });
    const otherLogin = await h.post('/api/platform/v1/auth/login', { email: 'other@session.test', password: PASSWORD });
    const other = { authorization: `Bearer ${otherLogin.json().data.accessToken as string}` };
    expect((await h.post(`/api/platform/v1/support-sessions/${session.id}/end`, undefined, { headers: other })).statusCode).toBe(403);
    expect(otherId).not.toBe(operatorId);
    expect(first.json().data.status).toBe('ended');
  });

  it('rejects agency tokens and records distinct concurrent sessions', async () => {
    const target = await agency('Concurrent Support');
    const one = await start(target);
    const two = await start(target);
    expect(one.statusCode).toBe(201);
    expect(two.statusCode).toBe(201);
    expect(one.json().data.id).not.toBe(two.json().data.id);
    const agencyUser = await h.agency('agency-token-support');
    expect((await h.app.inject({ method: 'GET', url: '/api/platform/v1/support-sessions', headers: agencyUser.headers })).statusCode).toBe(401);
    expect(await h.context.current().select().from(supportSessionsTable).where(eq(supportSessionsTable.tenantId, target))).toHaveLength(2);
    expect(await h.context.current().select().from(agenciesTable).where(eq(agenciesTable.id, target))).toHaveLength(1);
  });

  it('denies operators without the required platform permission', async () => {
    await expect(
      h.platform.supportSessions.list({ operatorId, permissions: [] }, { page: 1, limit: 20 }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('uses an active persisted session for tenant-scoped agency reads', async () => {
    const agencyUser = await h.agency('support-access-normal');
    const started = await start(agencyUser.tenantId);
    const sessionId = started.json().data.id as string;
    const supportHeaders = {
      ...headers,
      'x-support-session-id': sessionId,
    };

    const supportRead = await h.app.inject({
      method: 'GET',
      url: '/api/v1/agency/settings',
      headers: supportHeaders,
    });
    expect(supportRead.statusCode).toBe(200);
    expect(supportRead.json().data.name).toBe('support-access-normal');
    const platformRead = await h.app.inject({
      method: 'GET',
      url: '/api/platform/v1/agencies',
      headers: supportHeaders,
    });
    expect(platformRead.statusCode).toBe(403);
    expect(platformRead.json().error.code).toBe('SUPPORT_ACCESS_SCOPE');
    const secondOperatorId = await h.identity.provisioning.createOperator({
      email: 'different-support-operator@test.example',
      name: 'Different Support Operator',
      password: PASSWORD,
    });
    const secondOperatorLogin = await h.post('/api/platform/v1/auth/login', {
      email: 'different-support-operator@test.example',
      password: PASSWORD,
    });
    const wrongOperatorRead = await h.app.inject({
      method: 'GET',
      url: '/api/v1/agency/settings',
      headers: {
        authorization: `Bearer ${secondOperatorLogin.json().data.accessToken as string}`,
        'x-support-session-id': sessionId,
      },
    });
    expect(secondOperatorId).not.toBe(operatorId);
    expect(wrongOperatorRead.statusCode).toBe(401);

    const normalRead = await h.app.inject({
      method: 'GET',
      url: '/api/v1/agency/settings',
      headers: agencyUser.headers,
    });
    expect(normalRead.statusCode).toBe(200);
    const values = normalRead.json().data;
    const normalWrite = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/agency/settings',
      headers: agencyUser.headers,
      payload: { ...values, name: 'support-access-normal-updated' },
    });
    expect(normalWrite.statusCode).toBe(200);
    expect(JSON.stringify(supportRead.json())).not.toContain(sessionId);
    expect(JSON.stringify(supportRead.json())).not.toContain(headers.authorization);
  });

  it('rejects ended and expired sessions immediately', async () => {
    const agencyUser = await h.agency('support-access-lifecycle');
    const ended = (await start(agencyUser.tenantId)).json().data;
    const endedHeaders = { ...headers, 'x-support-session-id': ended.id as string };
    const endResponse = await h.post(
      `/api/platform/v1/support-sessions/${ended.id}/end`,
      undefined,
      { headers },
    );
    expect(endResponse.statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/agency/settings', headers: endedHeaders })).statusCode).toBe(401);

    const expired = (await start(agencyUser.tenantId)).json().data;
    const expiredHeaders = { ...headers, 'x-support-session-id': expired.id as string };
    h.clock.set(new Date(expired.expiresAt as string));
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/agency/settings', headers: expiredHeaders })).statusCode).toBe(401);
  });

  it('keeps support reads inside the session tenant', async () => {
    const supportAgency = await h.agency('support-scope-one');
    const otherAgency = await h.agency('support-scope-two');
    const created = await h.post('/api/v1/clients', {
      name: 'Other agency client',
      preferredName: null,
      dateOfBirth: null,
      serviceNotes: null,
      status: 'inquiry',
    }, { headers: otherAgency.headers });
    expect(created.statusCode).toBe(201);

    const session = (await start(supportAgency.tenantId)).json().data;
    const response = await h.app.inject({
      method: 'GET',
      url: `/api/v1/clients/${created.json().data.id as string}`,
      headers: { ...headers, 'x-support-session-id': session.id as string },
    });
    expect(response.statusCode).toBe(404);
  });

  it('allows read-only access to a suspended agency', async () => {
    const suspended = await agency('suspended-support-read');
    await h.platform.agencyLifecycle.suspend(
      { operatorId, permissions: ['platform.agencies.suspend'] },
      randomUUID(),
      suspended,
      1,
    );
    const session = (await start(suspended)).json().data;
    const response = await h.app.inject({
      method: 'GET',
      url: '/api/v1/agency/settings',
      headers: { ...headers, 'x-support-session-id': session.id as string },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.name).toBe('suspended-support-read');
  });

  it('rejects mutations across route methods before any handler can run', async () => {
    const target = await h.agency('support-readonly-writes');
    const session = (await start(target.tenantId)).json().data;
    const supportHeaders = { ...headers, 'x-support-session-id': session.id as string };
    const mutations = [
      { method: 'POST', url: '/api/v1/clients', payload: {} },
      { method: 'POST', url: '/api/v1/auth/login', payload: { email: 'nobody@example.test', password: 'irrelevant' } },
      { method: 'POST', url: `/api/platform/v1/agencies/${target.tenantId}/support-sessions`, payload: { justification: 'nested support start' } },
      { method: 'PUT', url: '/api/v1/agency/settings', payload: {} },
      { method: 'PATCH', url: `/api/v1/clients/${randomUUID()}`, payload: {} },
      { method: 'DELETE', url: `/api/v1/clients/${randomUUID()}/contacts/${randomUUID()}` },
      { method: 'POST', url: `/api/v1/scheduling/visits/${randomUUID()}/cancel`, payload: {} },
    ] as const;
    for (const mutation of mutations) {
      const response = await h.app.inject({ ...mutation, headers: supportHeaders });
      expect(response.statusCode, `${mutation.method} ${mutation.url}`).toBe(403);
      expect(response.json().error.code).toBe('SUPPORT_ACCESS_READ_ONLY');
    }
  });

  it('keeps the migration columns, constraints, and indexes aligned with Drizzle', async () => {
    const migration = await readFile(
      new URL('../src/database/migrations/0010_support_sessions.sql', import.meta.url),
      'utf8',
    );
    expect(getTableName(supportSessionsTable)).toBe('support_sessions');
    expect(Object.values(getTableColumns(supportSessionsTable)).map((column) => column.name).sort()).toEqual([
      'created_at', 'end_request_id', 'ended_at', 'ended_by_operator_id', 'expires_at',
      'id', 'justification', 'operator_id', 'start_request_id', 'tenant_id',
    ].sort());
    for (const name of [
      'support_sessions_operator_date_idx', 'support_sessions_tenant_date_idx',
      'support_sessions_expiry_idx', 'support_sessions_operator_active_idx',
      'expires_at > created_at', 'ended_at >= created_at', "justification ~ '[^[:space:]]'",
    ]) expect(migration).toContain(name);
  });
});
