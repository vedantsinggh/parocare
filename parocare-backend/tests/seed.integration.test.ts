import { afterEach, describe, expect, it } from 'vitest';

import { seedDemo, type SeedOptions } from '../src/scripts/seed-demo.js';
import { FakeHasher } from './fakes.js';
import { createHarness, engines, PASSWORD, type Harness } from './harness.js';

const DAY = 24 * 60 * 60_000;

describe.each(engines)('sample data on $engine', ({ open, concurrent }) => {
  let h: Harness;

  const options = (over: Partial<SeedOptions> = {}): SeedOptions => ({
    now: h.clock.now(),
    agencyName: 'Demo',
    ownerEmail: 'owner@demo.test',
    password: PASSWORD,
    emailFor: (name) => `${name}@demo.test`,
    passwords: new FakeHasher(),
    ...over,
  });

  afterEach(async () => {
    await h.close();
  });

  // Every weekday, in the morning and evening: the story depends on both.
  const moments = Array.from({ length: 7 }, (_, index) => index).flatMap((index) => [
    [index, 14] as const,
    [index, 28] as const,
  ]);

  // The dates behave alike on both engines, so the server samples a few.
  const chosen = concurrent ? moments.filter((_, index) => index % 5 === 0) : moments;

  it.each(chosen)('covers every situation on day %i at hour %i', async (index, hour) => {
    h = await createHarness(open);
    h.clock.set(new Date(Date.UTC(2026, 10, 30 + index, hour)));
    const result = await seedDemo(h.context, options());
    const owner = await h.login('owner@demo.test');
    const get = async (url: string, actor = owner) =>
      (await h.app.inject({ method: 'GET', url: `/api/v1${url}`, headers: actor.headers })).json()
        .data;

    const queue = (await get('/coverage')).map((item: { status: string }) => item.status);
    expect(new Set(queue)).toEqual(
      new Set(['uncovered', 'offered', 'accepted', 'escalated', 'problem']),
    );
    const statuses = async (table: string) =>
      Promise.all(
        ['scheduled', 'completed', 'in_progress', 'cancelled'].map((status) =>
          h.count(`${table} WHERE status = '${status}'`),
        ),
      );
    for (const total of await statuses('visits')) {
      expect(total).toBeGreaterThan(0);
    }
    expect(await h.count("visits WHERE override_reason = 'Renewal course booked'")).toBe(1);
    expect(await h.count("time_off_requests WHERE status = 'pending'")).toBe(2);

    const cara = await h.login('cara@demo.test');
    const mine = await get('/me/schedule', cara);
    const test = mine.visits.find((item: { service: string }) => item.service === 'Clock-in test');
    expect(await get(`/me/visits/${test.id}`, cara)).toMatchObject({ canClockIn: true });

    expect(result.logins).toHaveLength(9);
    // The running API must find no mail to send.
    expect(
      await h.count(
        "outbox_events WHERE processed_at IS NULL AND type = 'notifications.delivery.requested'",
      ),
    ).toBe(0);
    expect(await h.count("email_deliveries WHERE status <> 'cancelled'")).toBe(0);
    await h.worker.drain();
    expect(h.mailer.sent).toEqual([]);
  });

  it('uses the people and clients already there, and leaves the rest alone', async () => {
    h = await createHarness(open);
    h.clock.set(new Date('2026-12-01T09:00:00Z'));
    const owner = await h.agency('mine');
    const other = await h.agency('other');
    await h.join(owner, 'carer@mine.test', ['caregiver']);
    await h.invite(other, 'waiting@other.test', ['scheduler']);
    const client = await h.post(
      '/api/v1/clients',
      {
        name: 'Existing Person',
        preferredName: null,
        dateOfBirth: null,
        serviceNotes: 'Keep me',
        status: 'active',
      },
      { headers: owner.headers },
    );

    const result = await seedDemo(h.context, options({ ownerEmail: 'owner@mine.test' }));

    expect(result).toMatchObject({
      createdAgency: false,
      reusedClients: ['Existing Person'],
      linkedAccount: 'carer@mine.test',
    });
    expect(
      await h.count(`visits WHERE client_id = '${client.json().data.id}' AND caregiver_id IS NULL`),
    ).toBe(2);
    expect(await h.count("clients WHERE service_notes = 'Keep me'")).toBe(1);
    expect(await h.count(`clients WHERE tenant_id = '${other.tenantId}'`)).toBe(0);
    await h.login('carer@mine.test');
    // Another agency's real mail still goes out.
    h.mailer.sent.length = 0;
    await h.worker.drain();
    expect(h.mailer.sent.map((mail) => mail.to)).toContain('waiting@other.test');
  });

  it('refuses to run twice, and saves nothing if it fails', async () => {
    h = await createHarness(open);
    await seedDemo(h.context, options());
    const before = await h.count('visits');
    await expect(seedDemo(h.context, options())).rejects.toThrow(/already has caregivers/);
    expect(await h.count('visits')).toBe(before);
    await expect(
      seedDemo(
        h.context,
        // One address for everybody breaks part way through.
        options({ ownerEmail: 'owner@second.test', emailFor: () => 'same@second.test' }),
      ),
    ).rejects.toThrow();
    expect(await h.count("users WHERE email LIKE '%second.test'")).toBe(0);
  });

  it.runIf(concurrent)('seeds once when run twice together', async () => {
    h = await createHarness(open);
    await h.agency('pair');
    const run = () => seedDemo(h.context, options({ ownerEmail: 'owner@pair.test' }));
    const results = await Promise.allSettled([run(), run()]);
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
  });

  it('moves with the date it is run on', async () => {
    h = await createHarness(open);
    h.clock.set(new Date(Date.UTC(2030, 5, 12, 18) + DAY));
    await seedDemo(h.context, options());
    expect(await h.count("visits WHERE date >= '2030-06-13'")).toBeGreaterThan(50);
  });
});
