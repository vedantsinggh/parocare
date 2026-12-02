import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { OutboxWorker, type OutboxHandler } from '../src/shared/outbox/outbox-worker.js';
import { FakeClock, NoopLogger } from './fakes.js';
import { createHarness, engines, type Harness, type SignedIn } from './harness.js';

const start = new Date('2026-01-31T14:30:00.000Z');

describe.each(engines)('platform on $engine', ({ open, concurrent }) => {
  let h: Harness;
  let owner: SignedIn;

  const event = () => ({
    tenantId: owner.tenantId,
    type: 'test.thing.happened',
    payload: { thingId: '1' },
    occurredAt: start,
  });

  const worker = (handler: OutboxHandler, clock = new FakeClock(start)) =>
    new OutboxWorker(
      h.outbox,
      new Map([['test.thing.happened', [handler]]]),
      h.context,
      clock,
      new NoopLogger(),
      { maxAttempts: 2, baseDelayMs: 1_000, batchSize: 10 },
    );

  const invite = (headers: Record<string, string>, email = 'ada@example.com') =>
    h.invite(owner, email, ['scheduler'], {}, headers);

  beforeAll(async () => {
    h = await createHarness(open);
    owner = await h.agency('platform');
  });

  beforeEach(async () => {
    await h.exec(
      `TRUNCATE outbox_events, idempotency_keys;
       DELETE FROM users WHERE id <> '${owner.id}'`,
    );
  });

  afterAll(async () => {
    await h.close();
  });

  it('commits a change with its audit entry and event, or none of them', async () => {
    const audited = await h.count('audit_log');
    await expect(
      h.context.run(async () => {
        await h.outbox.publish(event());
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    expect(await h.count('outbox_events')).toBe(0);

    expect((await invite({})).statusCode).toBe(201);
    expect(await h.count('audit_log')).toBe(audited + 1);
    expect(await h.count('outbox_events')).toBe(1);

    expect((await invite({})).statusCode).toBe(409);
    expect(await h.count('audit_log')).toBe(audited + 1);
    expect(await h.count('outbox_events')).toBe(1);
  });

  it('refuses to change the audit log', async () => {
    for (const statement of [
      "UPDATE audit_log SET action = 'x'",
      'DELETE FROM audit_log',
      'TRUNCATE audit_log',
    ]) {
      await expect(h.exec(statement)).rejects.toThrow(/append-only/);
    }
  });

  it('processes an event once', async () => {
    const seen: string[] = [];
    const subject = worker(async (item) => void seen.push(item.type));
    await h.outbox.publish(event());

    expect(await subject.drain()).toBe(1);
    expect(await subject.drain()).toBe(0);
    expect(seen).toEqual(['test.thing.happened']);
  });

  it('undoes a failed handler, retries after a delay, then gives up', async () => {
    const clock = new FakeClock(start);
    let calls = 0;
    const subject = worker(async () => {
      calls += 1;
      await h.outbox.publish({ ...event(), type: 'test.side.effect' });
      // A database error, which must not poison the surrounding transaction.
      await h.context.current().execute(sql`select * from missing_table`);
    }, clock);
    await h.outbox.publish(event());

    expect(await subject.processNext()).toBe(true);
    expect(await h.count('outbox_events')).toBe(1);
    expect(await subject.processNext()).toBe(false);

    clock.advance(1_000);
    expect(await subject.processNext()).toBe(true);
    clock.advance(60_000);
    expect(await subject.processNext()).toBe(false);
    expect(calls).toBe(2);
    expect(await h.count('outbox_events WHERE failed_at IS NOT NULL AND attempts = 2')).toBe(1);
  });

  it.runIf(concurrent)('does not hand one event to two workers', async () => {
    let calls = 0;
    const subject = worker(async () => {
      calls += 1;
      await h.context.current().execute(sql`select pg_sleep(0.2)`);
    });
    await h.outbox.publish(event());

    const results = await Promise.all([subject.processNext(), subject.processNext()]);
    expect(results.sort()).toEqual([false, true]);
    expect(calls).toBe(1);
  });

  it('replays a repeated request and rejects a reused key', async () => {
    const headers = { 'idempotency-key': 'key-00000001' };
    const first = await invite(headers);
    const second = await invite(headers);

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.json()).toEqual(first.json());
    expect(await h.count('users')).toBe(2);

    const reused = await invite(headers, 'someone@example.com');
    expect(reused.statusCode).toBe(422);
    expect(reused.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('releases the key when the request fails', async () => {
    await invite({});
    const headers = { 'idempotency-key': 'key-00000002' };

    expect((await invite(headers)).statusCode).toBe(409);
    expect(await h.count('idempotency_keys')).toBe(0);
    expect((await invite(headers)).statusCode).toBe(409);
  });

  it('rejects a malformed key', async () => {
    expect((await invite({ 'idempotency-key': 'short' })).statusCode).toBe(422);
  });

  it.runIf(concurrent)('creates once when the same key arrives twice together', async () => {
    const headers = { 'idempotency-key': 'key-00000003' };
    const responses = await Promise.all([invite(headers), invite(headers)]);

    expect(responses.map((response) => response.statusCode)).toEqual([201, 201]);
    expect(responses[0]?.json().data.id).toBe(responses[1]?.json().data.id);
    expect(await h.count('users')).toBe(2);
  });
});
