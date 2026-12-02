import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHarness, engines, ORIGIN, PASSWORD, type Harness } from './harness.js';

const accounts = '/api/v1/identity/accounts';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe.each(engines)('identity on $engine', ({ open, concurrent }) => {
  let h: Harness;

  const get = (url: string, headers: Record<string, string>) =>
    h.app.inject({ method: 'GET', url, headers });

  const refresh = (cookie: string, headers: Record<string, string> = {}, area = 'v1') =>
    h.post(`/api/${area}/auth/refresh`, undefined, {
      headers,
      cookies: { [area === 'v1' ? 'parocare_refresh' : 'parocare_admin_refresh']: cookie },
    });

  const grants = (
    headers: Record<string, string>,
    id: string,
    payload: { roles: string[]; extraPermissions?: string[]; version: number },
  ) => h.app.inject({ method: 'PUT', url: `${accounts}/${id}/grants`, headers, payload });

  const version = async (headers: Record<string, string>, id: string): Promise<number> =>
    (await get(`${accounts}/${id}`, headers)).json().data.version;

  const deactivate = async (headers: Record<string, string>, id: string) =>
    h.post(`${accounts}/${id}/deactivate`, { version: await version(headers, id) }, { headers });

  beforeAll(async () => {
    h = await createHarness(open);
  });

  beforeEach(async () => {
    await h.worker.drain();
    h.mailer.sent.length = 0;
    h.mailer.failing = false;
  });

  afterAll(async () => {
    await h.close();
  });

  it('invites, activates once, and signs in', async () => {
    const owner = await h.agency('invite');
    const invited = await h.invite(owner, 'New.Person@invite.test', ['scheduler']);
    expect(invited.statusCode).toBe(201);
    expect(invited.json().data).toMatchObject({
      email: 'new.person@invite.test',
      status: 'invited',
      roles: ['scheduler'],
    });
    expect(h.mailer.sent).toHaveLength(0);
    await h.worker.drain();
    const token = h.mailer.tokenFor('new.person@invite.test');
    expect(h.mailer.sent[0]?.text).toContain(`${ORIGIN}/accept-invite#token=`);

    const preview = await h.post('/api/v1/auth/invitations/preview', { token });
    expect(preview.json().data).toMatchObject({ agencyName: 'invite' });

    const accept = { token, name: 'New Person', password: PASSWORD };
    const accepted = await h.post('/api/v1/auth/invitations/accept', accept);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().data.profile.permissions).toContain('scheduling.visits.create');
    expect(accepted.body).not.toContain(PASSWORD);
    expect((await h.post('/api/v1/auth/invitations/accept', accept)).statusCode).toBe(422);
    expect((await h.login('NEW.person@invite.test')).tenantId).toBe(owner.tenantId);
  });

  it('expires an invitation and replaces it when sent again', async () => {
    const owner = await h.agency('expiry');
    const { id } = (await h.invite(owner, 'late@expiry.test', ['scheduler'])).json().data;
    await h.worker.drain();
    const first = h.mailer.tokenFor('late@expiry.test');

    h.clock.advance(7 * DAY);
    expect((await h.post('/api/v1/auth/invitations/preview', { token: first })).statusCode).toBe(
      422,
    );

    await h.post(`${accounts}/${id}/invitation`, undefined, { headers: owner.headers });
    await h.worker.drain();
    const second = h.mailer.tokenFor('late@expiry.test');
    expect(second).not.toBe(first);
    expect((await h.post('/api/v1/auth/invitations/preview', { token: second })).statusCode).toBe(
      200,
    );
  });

  it('allows one agency per email', async () => {
    const owner = await h.agency('first');
    const other = await h.agency('second');
    await h.invite(owner, 'shared@x.test', ['scheduler']);

    expect((await h.invite(other, 'SHARED@x.test', ['scheduler'])).statusCode).toBe(409);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await h.agency('login');
    const wrong = await h.post('/api/v1/auth/login', {
      email: 'owner@login.test',
      password: 'wrong-password-123',
    });
    const unknown = await h.post('/api/v1/auth/login', {
      email: 'nobody@login.test',
      password: PASSWORD,
    });

    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error).toEqual(wrong.json().error);
  });

  it('keeps the refresh token in a restricted cookie', async () => {
    await h.agency('cookie');
    const response = await h.post('/api/v1/auth/login', {
      email: 'owner@cookie.test',
      password: PASSWORD,
    });

    expect(response.cookies[0]).toMatchObject({
      name: 'parocare_refresh',
      httpOnly: true,
      sameSite: 'Strict',
      path: '/api/v1/auth',
    });
    expect(response.body).not.toContain(response.cookies[0]?.value);
  });

  it('rotates the refresh token and ends the family when an old one returns', async () => {
    const owner = await h.agency('rotate');
    const next = h.signedIn(await refresh(owner.cookie));
    expect(next.cookie).not.toBe(owner.cookie);

    // A second tab arriving at the same moment is tolerated.
    expect((await refresh(owner.cookie)).statusCode).toBe(200);

    h.clock.advance(MINUTE);
    expect((await refresh(owner.cookie)).statusCode).toBe(401);
    expect((await refresh(next.cookie)).statusCode).toBe(401);
  });

  it('expires an unused session and refuses other origins', async () => {
    const owner = await h.agency('idle');
    expect((await refresh(owner.cookie, { origin: 'http://evil.test' })).statusCode).toBe(403);
    expect((await refresh(owner.cookie, { origin: ORIGIN })).statusCode).toBe(200);

    const idle = await h.login('owner@idle.test');
    h.clock.advance(14 * DAY);
    expect((await refresh(idle.cookie)).statusCode).toBe(401);
  });

  it('signs out', async () => {
    const owner = await h.agency('logout');
    const response = await h.post('/api/v1/auth/logout', undefined, {
      cookies: { parocare_refresh: owner.cookie },
    });

    expect(response.statusCode).toBe(200);
    expect((await refresh(owner.cookie)).statusCode).toBe(401);
  });

  it('resets a password, ends sessions, and does not reveal accounts', async () => {
    const owner = await h.agency('reset');
    const forgot = (email: string) => h.post('/api/v1/auth/password/forgot', { email });
    const known = await forgot('owner@reset.test');
    const unknown = await forgot('nobody@reset.test');
    expect(unknown.json().message).toBe(known.json().message);

    await h.worker.drain();
    expect(h.mailer.sent.map((mail) => mail.to)).toEqual(['owner@reset.test']);
    const token = h.mailer.tokenFor('owner@reset.test');
    // A reset link cannot be used as an invitation.
    expect((await h.post('/api/v1/auth/invitations/preview', { token })).statusCode).toBe(422);

    const body = { token, password: 'a-brand-new-password' };
    expect((await h.post('/api/v1/auth/password/reset', body)).statusCode).toBe(200);
    expect((await h.post('/api/v1/auth/password/reset', body)).statusCode).toBe(422);
    expect((await refresh(owner.cookie)).statusCode).toBe(401);
    await expect(h.login('owner@reset.test')).rejects.toThrow();
    await h.login('owner@reset.test', 'a-brand-new-password');
  });

  it('applies a deactivation on the next request and allows reactivation', async () => {
    const owner = await h.agency('deactivate');
    const staff = await h.join(owner, 'staff@deactivate.test', ['admin']);
    expect((await get(accounts, staff.headers)).statusCode).toBe(200);

    expect((await deactivate(owner.headers, staff.id)).statusCode).toBe(200);

    expect((await get(accounts, staff.headers)).statusCode).toBe(401);
    expect((await refresh(staff.cookie)).statusCode).toBe(401);
    await expect(h.login('staff@deactivate.test')).rejects.toThrow();

    await h.post(
      `${accounts}/${staff.id}/reactivate`,
      { version: await version(owner.headers, staff.id) },
      { headers: owner.headers },
    );
    await h.login('staff@deactivate.test');
  });

  it('applies new permissions on the next request', async () => {
    const owner = await h.agency('grants');
    const staff = await h.join(owner, 'staff@grants.test', ['scheduler']);
    expect((await get(accounts, staff.headers)).statusCode).toBe(403);

    const saved = await grants(owner.headers, staff.id, {
      roles: ['scheduler'],
      extraPermissions: ['identity.accounts.read'],
      version: await version(owner.headers, staff.id),
    });

    expect(saved.statusCode).toBe(200);
    expect(saved.json().data.extraPermissions).toEqual(['identity.accounts.read']);
    expect((await get(accounts, staff.headers)).statusCode).toBe(200);
    // Reading accounts does not include reading their permissions.
    const detail = await get(`${accounts}/${owner.id}`, staff.headers);
    expect(detail.json().data.effectivePermissions).toEqual([]);
  });

  it('stops anyone granting what they do not hold', async () => {
    const owner = await h.agency('escalate');
    const staff = await h.join(owner, 'staff@escalate.test', ['scheduler']);
    await grants(owner.headers, staff.id, {
      roles: ['scheduler'],
      extraPermissions: ['identity.accounts.read', 'identity.grants.update'],
      version: await version(owner.headers, staff.id),
    });
    const target = await h.join(owner, 'target@escalate.test', ['caregiver']);

    const attempt = await grants(staff.headers, target.id, {
      roles: ['admin'],
      version: await version(staff.headers, target.id),
    });

    expect(attempt.statusCode).toBe(403);
    expect(attempt.json().error.code).toBe('GRANT_NOT_HELD');
  });

  it('lets an admin set up caregivers but not touch owners', async () => {
    const owner = await h.agency('owners');
    const admin = await h.join(owner, 'admin@owners.test', ['admin']);
    expect((await h.invite(admin, 'carer@owners.test', ['caregiver'])).statusCode).toBe(201);

    const promote = await h.invite(admin, 'boss@owners.test', ['owner']);
    expect(promote.json().error.code).toBe('OWNER_ONLY');
    const self = await grants(admin.headers, admin.id, {
      roles: ['owner'],
      version: await version(admin.headers, admin.id),
    });
    expect(self.json().error.code).toBe('OWNER_ONLY');
    expect((await deactivate(admin.headers, owner.id)).json().error.code).toBe('OWNER_ONLY');
  });

  it('keeps one active owner', async () => {
    const owner = await h.agency('lastowner');

    expect((await deactivate(owner.headers, owner.id)).json().error.code).toBe('LAST_OWNER');
    const demote = await grants(owner.headers, owner.id, {
      roles: ['admin'],
      version: await version(owner.headers, owner.id),
    });
    expect(demote.json().error.code).toBe('LAST_OWNER');
  });

  it.runIf(concurrent)('keeps one owner when two remove each other at once', async () => {
    const first = await h.agency('race');
    const second = await h.join(first, 'second@race.test', ['owner']);
    const versions = {
      first: await version(first.headers, first.id),
      second: await version(first.headers, second.id),
    };

    const results = await Promise.all([
      h.post(
        `${accounts}/${second.id}/deactivate`,
        { version: versions.second },
        { headers: first.headers },
      ),
      h.post(
        `${accounts}/${first.id}/deactivate`,
        { version: versions.first },
        { headers: second.headers },
      ),
    ]);

    expect(results.filter((response) => response.statusCode === 200)).toHaveLength(1);
  });

  it('rejects a stale version', async () => {
    const owner = await h.agency('stale');
    const response = await h.app.inject({
      method: 'PATCH',
      url: `${accounts}/${owner.id}`,
      headers: owner.headers,
      payload: { name: 'Changed', version: 99 },
    });

    expect(response.statusCode).toBe(409);
  });

  it('never shows or changes another agency (acceptance scenario G)', async () => {
    const mine = await h.agency('tenant-a');
    const theirs = await h.agency('tenant-b');
    const url = `${accounts}/${theirs.id}`;
    const headers = mine.headers;

    const list = await get(`${accounts}?q=tenant-b`, headers);
    expect(list.json().pagination.totalItems).toBe(0);
    expect((await get(url, headers)).statusCode).toBe(404);
    const writes = await Promise.all([
      h.app.inject({ method: 'PATCH', url, headers, payload: { name: 'x', version: 1 } }),
      grants(headers, theirs.id, { roles: ['admin'], version: 1 }),
      h.post(`${url}/deactivate`, { version: 1 }, { headers }),
      h.post(`${url}/reactivate`, { version: 1 }, { headers }),
      h.post(`${url}/invitation`, undefined, { headers }),
    ]);
    expect(writes.map((response) => response.statusCode)).toEqual([404, 404, 404, 404, 404]);
  });

  it('denies each account route without its permission', async () => {
    const owner = await h.agency('denied');
    const carer = await h.join(owner, 'carer@denied.test', ['caregiver']);
    const url = `${accounts}/${owner.id}`;
    const { headers } = carer;

    const responses = await Promise.all([
      get(accounts, headers),
      get(url, headers),
      get('/api/v1/identity/roles', headers),
      h.invite(carer, 'x@denied.test', ['caregiver']),
      h.app.inject({ method: 'PATCH', url, headers, payload: { name: 'x', version: 1 } }),
      grants(headers, owner.id, { roles: ['admin'], version: 1 }),
      h.post(`${url}/deactivate`, { version: 1 }, { headers }),
      h.post(`${url}/reactivate`, { version: 1 }, { headers }),
      h.post(`${url}/invitation`, undefined, { headers }),
    ]);

    expect(responses.map((response) => response.statusCode)).toEqual(Array(9).fill(403));
  });

  it('keeps operator and agency sign-ins apart', async () => {
    const owner = await h.agency('platform');
    await h.identity.provisioning.createOperator({
      email: 'ops@parocare.test',
      name: 'Sam',
      password: PASSWORD,
    });
    const login = await h.post('/api/platform/v1/auth/login', {
      email: 'ops@parocare.test',
      password: PASSWORD,
    });
    expect(login.statusCode).toBe(200);
    const headers = { authorization: `Bearer ${login.json().data.accessToken}` };
    const cookie = login.cookies[0]?.value ?? '';

    expect((await get('/api/platform/v1/me', headers)).statusCode).toBe(200);
    expect((await get(accounts, headers)).statusCode).toBe(401);
    expect((await get('/api/platform/v1/me', owner.headers)).statusCode).toBe(401);
    expect((await refresh(cookie)).statusCode).toBe(401);
    expect((await refresh(owner.cookie, {}, 'platform/v1')).statusCode).toBe(401);
    expect((await refresh(cookie, {}, 'platform/v1')).statusCode).toBe(200);
    // An agency account cannot sign in to the platform.
    const agency = await h.post('/api/platform/v1/auth/login', {
      email: 'owner@platform.test',
      password: PASSWORD,
    });
    expect(agency.statusCode).toBe(401);
  });

  it('shuts out a suspended agency', async () => {
    const owner = await h.agency('suspended');
    await h.exec(`UPDATE agencies SET status = 'suspended' WHERE id = '${owner.tenantId}'`);

    expect((await get(accounts, owner.headers)).statusCode).toBe(401);
    expect((await refresh(owner.cookie)).statusCode).toBe(401);
    await expect(h.login('owner@suspended.test')).rejects.toThrow();
  });
});
