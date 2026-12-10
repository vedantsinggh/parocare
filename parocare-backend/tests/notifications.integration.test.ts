import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RETRY_DELAYS_MS } from '../src/modules/notifications/domain/delivery.js';
import { createHarness, engines, type Harness, type SignedIn } from './harness.js';

const inbox = '/api/v1/notifications';
const settings = '/api/v1/agency/settings';

describe.each(engines)('notifications and settings on $engine', ({ open }) => {
  let h: Harness;

  const get = (url: string, actor: SignedIn) =>
    h.app.inject({ method: 'GET', url, headers: actor.headers });

  const post = (url: string, actor: SignedIn, payload?: object) =>
    h.post(url, payload, { headers: actor.headers });

  const save = (actor: SignedIn, payload: object) =>
    h.app.inject({ method: 'PUT', url: settings, headers: actor.headers, payload });

  const titles = async (actor: SignedIn): Promise<string[]> =>
    (await get(inbox, actor)).json().data.map((item: { title: string }) => item.title);

  const followUps = async (actor: SignedIn) =>
    (await get(`${inbox}/follow-ups`, actor)).json().data as Array<{
      id: string;
      recipientEmail: string;
      attempts: number;
    }>;

  /** Runs every retry until the delivery gives up. */
  const exhaustRetries = async () => {
    await h.worker.drain();
    for (const delay of RETRY_DELAYS_MS) {
      h.clock.advance(delay);
      await h.worker.drain();
    }
  };

  beforeAll(async () => {
    h = await createHarness(open);
  });

  beforeEach(async () => {
    h.mailer.failing = false;
    await h.worker.drain();
    h.mailer.sent.length = 0;
  });

  afterAll(async () => {
    await h.close();
  });

  it('flags a phone follow-up when email keeps failing (acceptance scenario H)', async () => {
    const owner = await h.agency('failing');
    h.mailer.failing = true;
    await h.invite(owner, 'unreached@failing.test', ['scheduler']);

    await h.worker.drain();
    expect(await followUps(owner)).toEqual([]);
    expect(await h.count("email_deliveries WHERE status = 'pending' AND attempts = 1")).toBe(1);
    // Nothing is retried before its wait is over.
    await h.worker.drain();
    expect(await h.count('email_deliveries WHERE attempts = 1')).toBeGreaterThan(0);

    await exhaustRetries();

    expect(await followUps(owner)).toMatchObject([
      { recipientEmail: 'unreached@failing.test', attempts: RETRY_DELAYS_MS.length + 1 },
    ]);
    expect(await h.count("email_deliveries WHERE status = 'failed'")).toBe(1);
    expect(await h.count("email_deliveries WHERE last_error LIKE '%unavailable%'")).toBe(1);
    expect(await titles(owner)).toContain('Email could not be delivered');
    // A failed send leaves no usable link behind.
    expect(await h.count(`one_time_tokens WHERE tenant_id = '${owner.tenantId}'`)).toBe(0);
  });

  it('delivers on a later attempt', async () => {
    const owner = await h.agency('flaky');
    h.mailer.failing = true;
    await h.invite(owner, 'later@flaky.test', ['scheduler']);
    await h.worker.drain();

    h.mailer.failing = false;
    h.clock.advance(RETRY_DELAYS_MS[0]);
    await h.worker.drain();

    expect(h.mailer.sent.map((mail) => mail.to)).toEqual(['later@flaky.test']);
    expect(await followUps(owner)).toEqual([]);
  });

  it('retries on request, or records that someone phoned', async () => {
    const owner = await h.agency('resolve');
    h.mailer.failing = true;
    await h.invite(owner, 'one@resolve.test', ['scheduler']);
    await h.invite(owner, 'two@resolve.test', ['scheduler']);
    await exhaustRetries();
    const [first, second] = await followUps(owner);

    h.mailer.failing = false;
    expect((await post(`${inbox}/follow-ups/${first?.id}/retry`, owner)).statusCode).toBe(200);
    await h.worker.drain();
    expect(h.mailer.sent).toHaveLength(1);

    const resolve = `${inbox}/follow-ups/${second?.id}/resolve`;
    expect((await post(resolve, owner, { note: 'Phoned' })).statusCode).toBe(200);
    expect((await post(resolve, owner, { note: 'Again' })).statusCode).toBe(422);
    expect(await followUps(owner)).toEqual([]);
  });

  it('clears the flag when a newer message of the same kind arrives', async () => {
    const owner = await h.agency('newer');
    h.mailer.failing = true;
    const { id } = (await h.invite(owner, 'x@newer.test', ['scheduler'])).json().data;
    await exhaustRetries();
    expect(await followUps(owner)).toHaveLength(1);

    h.mailer.failing = false;
    await post(`/api/v1/identity/accounts/${id}/invitation`, owner);
    await h.worker.drain();

    expect(await followUps(owner)).toEqual([]);
  });

  it('does not send mail that no longer applies', async () => {
    const owner = await h.agency('cancel');
    const invited = (await h.invite(owner, 'gone@cancel.test', ['scheduler'])).json().data;
    await post(`/api/v1/identity/accounts/${invited.id}/deactivate`, owner, {
      version: invited.version,
    });

    await h.worker.drain();

    expect(h.mailer.sent).toEqual([]);
    expect(await h.count("email_deliveries WHERE status = 'cancelled'")).toBeGreaterThan(0);
  });

  it('tells the inviter when an invitation is accepted, in the app and by email', async () => {
    const owner = await h.agency('accepted');
    await save(owner, {
      name: 'accepted',
      timezone: 'America/Vancouver',
      opsEmail: 'ops@accepted.test',
      offerDeadlineMinutes: null,
      visitToleranceMinutes: 15,
      timesheetPeriod: 'biweekly',
      timesheetAnchor: '2026-01-05',
      version: 1,
    });
    await h.join(owner, 'new@accepted.test', ['scheduler']);
    h.mailer.sent.length = 0;
    await h.worker.drain();

    expect(await titles(owner)).toEqual(['Invitation accepted']);
    expect(h.mailer.sent).toMatchObject([
      { to: 'owner@accepted.test', replyTo: 'ops@accepted.test' },
    ]);
    expect(h.mailer.sent[0]?.text).toContain('http://app.test/staff/');
  });

  it('keeps each inbox private and tracks what is unread', async () => {
    const owner = await h.agency('private');
    const staff = await h.join(owner, 'staff@private.test', ['scheduler']);
    const [mine] = (await get(inbox, owner)).json().data;
    const unread = async (actor: SignedIn) =>
      (await get(`${inbox}/unread-count`, actor)).json().data.unread;

    expect(await titles(staff)).toEqual([]);
    expect((await post(`${inbox}/${mine.id}/read`, staff)).statusCode).toBe(404);
    expect(await unread(owner)).toBe(1);

    expect((await post(`${inbox}/${mine.id}/read`, owner)).statusCode).toBe(200);
    expect(await unread(owner)).toBe(0);
    expect((await get(`${inbox}?unreadOnly=true`, owner)).json().pagination.totalItems).toBe(0);
    expect((await post(`${inbox}/read-all`, owner)).statusCode).toBe(200);
  });

  it('tells a person when someone else changes their access', async () => {
    const owner = await h.agency('access');
    const staff = await h.join(owner, 'staff@access.test', ['scheduler']);
    const url = `/api/v1/identity/accounts/${staff.id}`;
    const { version } = (await get(url, owner)).json().data;

    await h.app.inject({
      method: 'PUT',
      url: `${url}/grants`,
      headers: owner.headers,
      payload: { roles: ['admin'], version },
    });

    expect(await titles(staff)).toEqual(['Your access changed']);
  });

  it('saves settings with no invented offer deadline', async () => {
    const owner = await h.agency('settings');
    const initial = (await get(settings, owner)).json().data;
    expect(initial).toEqual({
      name: 'settings',
      timezone: 'America/Vancouver',
      opsEmail: null,
      offerDeadlineMinutes: null,
      visitToleranceMinutes: 15,
      timesheetPeriod: 'biweekly',
      timesheetAnchor: '2026-01-05',
      version: 1,
    });

    const change = { ...initial, name: 'Renamed', offerDeadlineMinutes: 240 };
    expect((await save(owner, change)).json().data).toMatchObject({
      name: 'Renamed',
      offerDeadlineMinutes: 240,
      version: 2,
    });
    expect((await save(owner, change)).statusCode).toBe(409);
    expect((await get('/api/v1/me', owner)).json().data.agencyName).toBe('Renamed');
    for (const bad of [{ timezone: 'Mars/Base' }, { offerDeadlineMinutes: 1 }]) {
      expect((await save(owner, { ...change, version: 2, ...bad })).statusCode).toBe(422);
    }
    const audited = `audit_log WHERE action = 'agency.settings.updated'
      AND tenant_id = '${owner.tenantId}'`;
    expect(await h.count(audited)).toBe(1);
  });

  it('keeps agencies apart and checks permissions', async () => {
    const mine = await h.agency('apart-a');
    const theirs = await h.agency('apart-b');
    h.mailer.failing = true;
    await h.invite(theirs, 'x@apart-b.test', ['scheduler']);
    await exhaustRetries();
    const [item] = await followUps(theirs);

    expect(await followUps(mine)).toEqual([]);
    for (const action of ['retry', 'resolve']) {
      const response = await post(`${inbox}/follow-ups/${item?.id}/${action}`, mine, {});
      expect(response.statusCode).toBe(404);
    }

    h.mailer.failing = false;
    const carer = await h.join(mine, 'carer@apart-a.test', ['caregiver']);
    const denied = await Promise.all([
      get(settings, carer),
      save(carer, {
        name: 'x',
        timezone: 'America/Vancouver',
        opsEmail: null,
        offerDeadlineMinutes: null,
        visitToleranceMinutes: 15,
        timesheetPeriod: 'biweekly',
        timesheetAnchor: '2026-01-05',
        version: 1,
      }),
      get(`${inbox}/follow-ups`, carer),
      post(`${inbox}/follow-ups/${item?.id}/retry`, carer),
      post(`${inbox}/follow-ups/${item?.id}/resolve`, carer, {}),
    ]);
    expect(denied.map((response) => response.statusCode)).toEqual([403, 403, 403, 403, 403]);
    expect((await get(inbox, carer)).statusCode).toBe(200);
  });
});
