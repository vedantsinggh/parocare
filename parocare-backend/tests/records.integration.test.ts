import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createHarness, engines, type Harness, type SignedIn } from './harness.js';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

// The harness clock is 2026-01-31 14:30 UTC, which is the same day in Vancouver.
const TODAY = '2026-01-31';

const profile = {
  name: 'Margaret Chen',
  preferredName: null,
  dateOfBirth: '1942-03-12',
  serviceNotes: 'Prefers mornings',
};
const contact = {
  name: 'David Chen',
  relationship: 'Son',
  phone: '604-555-0100',
  email: null,
  isPrimary: true,
  canAuthorize: true,
  authorityNote: null,
};
const location = {
  label: 'Home',
  addressLine1: '1412 Oak Street',
  addressLine2: null,
  city: 'Vancouver',
  province: 'BC',
  postalCode: 'V6H 1C1',
  accessNotes: null,
  isPrimary: true,
};
const carer = {
  name: 'Asha Patel',
  email: 'asha@example.com',
  phone: null,
  status: 'active',
  skills: ['Lifting'],
  preferredWeeklyMinutes: 2250,
};

describe.each(engines)('clients and caregivers on $engine', ({ open, concurrent }) => {
  let h: Harness;

  const call = (actor: SignedIn, method: Method, url: string, payload?: object) =>
    h.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: actor.headers,
      ...(payload ? { payload } : {}),
    });

  const create = async (actor: SignedIn, url: string, payload: object) => {
    const response = await call(actor, 'POST', url, payload);
    if (response.statusCode !== 201) {
      throw new Error(`${url}: ${response.body}`);
    }
    return response.json().data;
  };

  const read = async (actor: SignedIn, url: string) => (await call(actor, 'GET', url)).json().data;

  /** One of every record, for the isolation and permission checks. */
  const seed = async (owner: SignedIn) => {
    const client = await create(owner, '/clients', { ...profile, status: 'active' });
    const person = await create(owner, `/clients/${client.id}/contacts`, contact);
    const place = await create(owner, `/clients/${client.id}/locations`, location);
    const caregiver = await create(owner, '/caregivers', carer);
    const type = await create(owner, '/credential-types', { name: 'First Aid', mandatory: true });
    const engagement = await create(owner, `/caregivers/${caregiver.id}/engagements`, {
      type: 'employee',
      startsOn: '2026-01-01',
      endsOn: null,
    });
    const credential = await create(owner, `/caregivers/${caregiver.id}/credentials`, {
      credentialTypeId: type.id,
      reference: null,
      issuedOn: null,
      expiresOn: '2027-01-01',
    });
    const timeOff = await create(owner, `/caregivers/${caregiver.id}/time-off`, {
      startsOn: '2026-02-13',
      endsOn: '2026-02-13',
      reason: 'Personal',
    });
    return { client, person, place, caregiver, type, engagement, credential, timeOff };
  };

  type Seed = Awaited<ReturnType<typeof seed>>;

  /** Every route that names a record, with a body that would be valid for its owner. */
  const routes = (s: Seed): Array<[Method, string, object?]> => {
    const c = `/clients/${s.client.id}`;
    const g = `/caregivers/${s.caregiver.id}`;
    const requirements = {
      serviceType: null,
      careNotes: null,
      requiredCredentialTypeIds: [],
      requiredSkills: [],
      excludedCaregiverIds: [],
      version: 0,
    };
    const engagement = { type: 'employee', startsOn: '2026-01-01', endsOn: null };
    const credential = {
      credentialTypeId: s.type.id,
      reference: null,
      issuedOn: null,
      expiresOn: null,
    };
    return [
      ['GET', c],
      ['PATCH', c, { ...profile, version: 1 }],
      ['GET', `${c}/status-impact`],
      ['POST', `${c}/status`, { status: 'on_hold', reason: 'x', version: 1 }],
      ['GET', `${c}/status-history`],
      ['GET', `${c}/contacts`],
      ['POST', `${c}/contacts`, contact],
      ['PATCH', `${c}/contacts/${s.person.id}`, { ...contact, version: 1 }],
      ['DELETE', `${c}/contacts/${s.person.id}`],
      ['GET', `${c}/locations`],
      ['POST', `${c}/locations`, location],
      ['PATCH', `${c}/locations/${s.place.id}`, { ...location, version: 1 }],
      ['GET', `${c}/requirements`],
      ['PUT', `${c}/requirements`, requirements],
      ['GET', g],
      ['PATCH', g, { ...carer, version: 1 }],
      ['GET', `${g}/engagements`],
      ['POST', `${g}/engagements`, engagement],
      ['PATCH', `${g}/engagements/${s.engagement.id}`, { ...engagement, version: 1 }],
      ['PATCH', `/credential-types/${s.type.id}`, { name: 'x', mandatory: false, version: 1 }],
      ['GET', `${g}/credentials`],
      ['POST', `${g}/credentials`, credential],
      ['PATCH', `${g}/credentials/${s.credential.id}`, { ...credential, version: 1 }],
      ['GET', `${g}/availability`],
      ['PUT', `${g}/availability`, { weekly: [], exceptions: [], version: 0 }],
      ['POST', `${g}/time-off`, { startsOn: TODAY, endsOn: TODAY, reason: null }],
      ['GET', `/time-off/${s.timeOff.id}/impact`],
      ['POST', `/time-off/${s.timeOff.id}/decision`, { decision: 'approved', version: 1 }],
    ];
  };

  beforeAll(async () => {
    h = await createHarness(open);
  });

  afterAll(async () => {
    await h.close();
  });

  it('never shows or changes another agency’s records (acceptance scenario G)', async () => {
    const mine = await h.agency('records-a');
    const theirs = await h.agency('records-b');
    const s = await seed(theirs);

    for (const [method, url, body] of routes(s)) {
      const response = await call(mine, method, url, body);
      // A body naming their credential type is rejected before the caregiver is looked up.
      expect([404, 422], `${method} ${url}`).toContain(response.statusCode);
    }
    for (const url of ['/clients', '/caregivers']) {
      expect((await call(mine, 'GET', url)).json().pagination.totalItems).toBe(0);
    }
    expect(await read(mine, '/credential-types')).toEqual([]);
    expect(await read(mine, '/time-off')).toEqual([]);
    // Naming their records from inside my own is refused too.
    const client = await create(mine, '/clients', { ...profile, status: 'inquiry' });
    const response = await call(mine, 'PUT', `/clients/${client.id}/requirements`, {
      serviceType: null,
      careNotes: null,
      requiredCredentialTypeIds: [],
      requiredSkills: [],
      excludedCaregiverIds: [s.caregiver.id],
      version: 0,
    });
    expect(response.statusCode).toBe(422);
  });

  it('denies every route to someone without the permission', async () => {
    const owner = await h.agency('records-denied');
    const s = await seed(owner);
    const outsider = await h.join(owner, 'carer@records-denied.test', ['caregiver']);
    const all: Array<[Method, string, object?]> = [
      ...routes(s),
      ['GET', '/clients'],
      ['POST', '/clients', { ...profile, status: 'active' }],
      ['GET', '/caregivers'],
      ['POST', '/caregivers', carer],
      ['GET', '/credential-types'],
      ['POST', '/credential-types', { name: 'CPR', mandatory: false }],
      ['GET', '/time-off'],
    ];

    for (const [method, url, body] of all) {
      const response = await call(outsider, method, url, body);
      expect(response.statusCode, `${method} ${url}`).toBe(403);
    }
  });

  it('keeps status history and never rewrites it', async () => {
    const owner = await h.agency('status');
    const client = await create(owner, '/clients', { ...profile, status: 'inquiry' });
    const change = (status: string, reason: string, version: number) =>
      call(owner, 'POST', `/clients/${client.id}/status`, { status, reason, version });

    expect((await change('active', 'Agreement signed', 1)).statusCode).toBe(200);
    expect((await change('active', 'Again', 2)).statusCode).toBe(422);
    expect((await change('hospitalized', 'Admitted', 1)).statusCode).toBe(409);
    expect((await change('hospitalized', 'Admitted', 2)).json().data.status).toBe('hospitalized');
    expect(await read(owner, `/clients/${client.id}/status-impact`)).toEqual([]);

    h.clock.advance(1000);
    const history = await read(owner, `/clients/${client.id}/status-history`);
    expect(history.map((item: { toStatus: string }) => item.toStatus).sort()).toEqual([
      'active',
      'hospitalized',
      'inquiry',
    ]);
    // A refused change leaves no history behind.
    expect(history).toHaveLength(3);
  });

  it('lists clients with their primary contact and filters by status and name', async () => {
    const owner = await h.agency('listing');
    const s = await seed(owner);
    await create(owner, '/clients', { ...profile, name: 'James Wong', status: 'inquiry' });
    const second = await create(owner, `/clients/${s.client.id}/contacts`, {
      ...contact,
      name: 'Lisa Chen',
    });

    const all = (await call(owner, 'GET', '/clients?direction=asc')).json().data;
    expect(all).toMatchObject([
      { name: 'James Wong', primaryContact: null, locationCount: 0 },
      { name: 'Margaret Chen', primaryContact: 'Lisa Chen', locationCount: 1 },
    ]);
    const contacts = await read(owner, `/clients/${s.client.id}/contacts`);
    expect(contacts.filter((item: { isPrimary: boolean }) => item.isPrimary)).toMatchObject([
      { id: second.id },
    ]);
    for (const [query, names] of [
      ['status=inquiry', ['James Wong']],
      ['q=marg', ['Margaret Chen']],
    ] as const) {
      const found = (await call(owner, 'GET', `/clients?${query}`)).json().data;
      expect(found.map((item: { name: string }) => item.name)).toEqual(names);
    }

    await call(owner, 'DELETE', `/clients/${s.client.id}/contacts/${second.id}`);
    expect(await read(owner, `/clients/${s.client.id}/contacts`)).toHaveLength(1);
  });

  it('records requirements and audits changed fields without their values', async () => {
    const owner = await h.agency('requirements');
    const s = await seed(owner);
    const url = `/clients/${s.client.id}/requirements`;
    const body = {
      serviceType: 'Personal care',
      careNotes: 'Confidential detail',
      requiredCredentialTypeIds: [s.type.id],
      requiredSkills: ['Lifting'],
      excludedCaregiverIds: [s.caregiver.id],
    };

    expect((await call(owner, 'PUT', url, { ...body, version: 0 })).statusCode).toBe(200);
    expect((await call(owner, 'PUT', url, { ...body, version: 0 })).statusCode).toBe(409);
    expect(await read(owner, url)).toMatchObject({ ...body, version: 1 });
    expect(await h.count("audit_log WHERE details::text LIKE '%Confidential%'")).toBe(0);
    expect(await h.count("audit_log WHERE action = 'clients.requirements.created'")).toBe(1);
  });

  it('allows one engagement at a time', async () => {
    const owner = await h.agency('engagements');
    const s = await seed(owner);
    const url = `/caregivers/${s.caregiver.id}/engagements`;
    const contractor = { type: 'contractor', startsOn: '2026-06-01', endsOn: null };

    expect((await call(owner, 'POST', url, contractor)).statusCode).toBe(422);
    await call(owner, 'PATCH', `${url}/${s.engagement.id}`, {
      type: 'employee',
      startsOn: '2026-01-01',
      endsOn: '2026-05-31',
      version: 1,
    });
    expect((await call(owner, 'POST', url, contractor)).statusCode).toBe(201);
    expect((await read(owner, '/caregivers/'.concat(s.caregiver.id))).status).toBe('active');
    const [listed] = (await call(owner, 'GET', '/caregivers')).json().data;
    expect(listed.engagement).toBe('employee');
  });

  it('summarises credentials and rejects duplicates and bad dates', async () => {
    const owner = await h.agency('credentials');
    const s = await seed(owner);
    const cpr = await create(owner, '/credential-types', { name: 'CPR', mandatory: true });
    const url = `/caregivers/${s.caregiver.id}/credentials`;
    const summary = async () =>
      (await call(owner, 'GET', '/caregivers')).json().data[0].credentials;

    expect(await summary()).toEqual({ expired: 0, expiring: 0, missingMandatory: 1 });
    const body = { credentialTypeId: cpr.id, reference: null, issuedOn: null };
    expect((await create(owner, url, { ...body, expiresOn: '2026-02-10' })).status).toBe(
      'expiring',
    );
    expect(await summary()).toEqual({ expired: 0, expiring: 1, missingMandatory: 0 });

    const duplicate = await call(owner, 'POST', '/credential-types', {
      name: 'first aid',
      mandatory: false,
    });
    expect(duplicate.statusCode).toBe(409);
    const backwards = { ...body, issuedOn: '2026-02-01', expiresOn: '2026-01-01' };
    expect((await call(owner, 'POST', url, backwards)).statusCode).toBe(422);
  });

  it('saves availability and decides time off once', async () => {
    const owner = await h.agency('availability');
    const s = await seed(owner);
    const url = `/caregivers/${s.caregiver.id}/availability`;
    const week = {
      weekly: [{ weekday: 1, startMinute: 540, endMinute: 1020 }],
      exceptions: [],
    };

    expect((await call(owner, 'PUT', url, { ...week, version: 0 })).statusCode).toBe(200);
    const reversed = { weekly: [{ weekday: 1, startMinute: 600, endMinute: 540 }] };
    expect(
      (await call(owner, 'PUT', url, { ...reversed, exceptions: [], version: 1 })).statusCode,
    ).toBe(422);
    expect(await read(owner, url)).toMatchObject({ ...week, version: 1 });

    const decide = `/time-off/${s.timeOff.id}/decision`;
    const approved = await call(owner, 'POST', decide, { decision: 'approved', version: 1 });
    expect(approved.json().data).toMatchObject({
      status: 'approved',
      caregiverName: 'Asha Patel',
    });
    expect(
      (await call(owner, 'POST', decide, { decision: 'declined', reason: 'Too late', version: 2 }))
        .statusCode,
    ).toBe(422);
    expect(await read(owner, '/time-off?status=pending')).toEqual([]);

    const second = await create(owner, `/caregivers/${s.caregiver.id}/time-off`, {
      startsOn: '2026-03-01',
      endsOn: '2026-03-01',
      reason: 'Appointment',
    });
    const secondDecide = `/time-off/${second.id}/decision`;
    expect(
      (await call(owner, 'POST', secondDecide, { decision: 'declined', version: 1 })).statusCode,
    ).toBe(422);
    const declined = await call(owner, 'POST', secondDecide, {
      decision: 'declined',
      reason: 'Short staffed on that day',
      version: 1,
    });
    expect(declined.statusCode).toBe(200);
    expect(declined.json().data).toMatchObject({
      status: 'declined',
      decisionReason: 'Short staffed on that day',
    });
  });

  it.runIf(concurrent)('keeps engagements apart when two are added at once', async () => {
    const owner = await h.agency('engagement-race');
    const caregiver = await create(owner, '/caregivers', carer);
    const url = `/caregivers/${caregiver.id}/engagements`;
    const body = { type: 'employee', startsOn: '2026-01-01', endsOn: null };

    const results = await Promise.all([
      call(owner, 'POST', url, body),
      call(owner, 'POST', url, body),
    ]);

    expect(results.map((response) => response.statusCode).sort()).toEqual([201, 422]);
  });
});
