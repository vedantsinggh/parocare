import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createHarness, engines, type Harness, type SignedIn } from './harness.js';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';

// The clock starts on Saturday 2026-01-31, 06:30 in Vancouver (UTC-8).
const TODAY = '2026-01-31';
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 0, 31, hour + 8, minute));

describe.each(engines)('verification on $engine', ({ open, concurrent }) => {
  let h: Harness;
  let n = 0;

  const call = (actor: SignedIn, method: Method, url: string, payload?: object) =>
    h.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: actor.headers,
      ...(payload ? { payload } : {}),
    });
  const ok = async (actor: SignedIn, method: Method, url: string, payload?: object) => {
    const response = await call(actor, method, url, payload);
    if (response.statusCode >= 300) {
      throw new Error(`${method} ${url}: ${response.body}`);
    }
    return response.json().data;
  };
  const code = async (actor: SignedIn, method: Method, url: string, payload?: object) => {
    const response = await call(actor, method, url, payload);
    return response.statusCode < 300 ? 'OK' : response.json().error.code;
  };

  /** An agency with one caregiver who signs in, and their visits today. */
  const setup = async (slots: Array<[number, number]>) => {
    n += 1;
    h.clock.set(at(6, 30));
    const label = `ver${n}${concurrent ? 'p' : 'l'}`;
    const owner = await h.agency(label);
    const client = await ok(owner, 'POST', '/clients', {
      name: 'Margaret Chen',
      preferredName: null,
      dateOfBirth: null,
      serviceNotes: null,
      status: 'active',
    });
    const place = await ok(owner, 'POST', `/clients/${client.id}/locations`, {
      label: 'Home',
      addressLine1: '1 Oak',
      addressLine2: null,
      city: 'Vancouver',
      province: 'BC',
      postalCode: 'V6H',
      accessNotes: null,
      isPrimary: true,
    });
    const person = await ok(owner, 'POST', '/caregivers', {
      name: 'Asha',
      email: `asha@${label}.test`,
      phone: null,
      status: 'active',
      skills: [],
      preferredWeeklyMinutes: null,
    });
    await ok(owner, 'POST', `/caregivers/${person.id}/engagements`, {
      type: 'employee',
      startsOn: '2026-01-01',
      endsOn: null,
    });
    await ok(owner, 'POST', `/caregivers/${person.id}/invitation`);
    await h.worker.drain();
    const carer = h.signedIn(
      await h.post('/api/v1/auth/invitations/accept', {
        token: h.mailer.tokenFor(`asha@${label}.test`),
        name: 'Asha',
        password: 'correct-horse-battery',
      }),
    );
    const visits = [];
    for (const [startMinute, endMinute] of slots) {
      visits.push(
        await ok(owner, 'POST', '/schedule/visits', {
          locationId: place.id,
          startMinute,
          endMinute,
          service: null,
          instructions: null,
          clientId: client.id,
          date: TODAY,
          caregiverId: person.id,
          overrideReason: null,
        }),
      );
    }
    await ok(owner, 'POST', '/schedule/publication', { date: TODAY });
    return { owner, carer, visits, label, place, client };
  };

  const press = (carer: SignedIn, id: string, which: 'in' | 'out', time: Date) => {
    h.clock.set(time);
    return ok(carer, 'POST', `/me/visits/${id}/clock-${which}`);
  };
  const queue = async (owner: SignedIn, state = 'open') =>
    (await ok(owner, 'GET', `/verification/exceptions?state=${state}`)).map(
      (item: { visit: { id: string }; outcome: { exceptions: Array<{ code: string }> } }) => ({
        id: item.visit.id,
        codes: item.outcome.exceptions.map((exception) => exception.code),
      }),
    );
  const review = async (owner: SignedIn, id: string, body: object) => {
    const { visit } = await ok(owner, 'GET', `/verification/visits/${id}`);
    return call(owner, 'POST', `/verification/visits/${id}/review`, {
      ...body,
      version: visit.version,
    });
  };

  beforeAll(async () => {
    h = await createHarness(open);
  });

  afterAll(async () => {
    await h.close();
  });

  it('turns a short or unclosed visit into an exception and corrects it (F)', async () => {
    const { owner, carer, visits } = await setup([
      [540, 660],
      [720, 780],
      [840, 900],
      [960, 1020],
    ]);
    const [short, unclosed, clean, missed] = visits;
    await press(carer, short.id, 'in', at(9, 12));
    await press(carer, short.id, 'out', at(10, 40));
    await press(carer, unclosed.id, 'in', at(12));
    await press(carer, clean.id, 'in', at(14, 2));
    await press(carer, clean.id, 'out', at(15, 1));
    h.clock.set(at(19));

    expect(await queue(owner)).toEqual([
      { id: short.id, codes: ['earlyFinish'] },
      { id: unclosed.id, codes: ['missingClockOut'] },
      { id: missed.id, codes: ['missed'] },
    ]);

    // Cannot overwrite the phone-recorded clock-in time when correcting a missing clock-out.
    const tampered = await review(owner, unclosed.id, {
      action: 'corrected',
      reason: 'Attempting to shift clock-in',
      start: { date: TODAY, minute: 725 },
      end: { date: TODAY, minute: 782 },
    });
    expect(tampered.statusCode).toBe(422);

    // The caregiver forgot to clock out; the office records when they really left.
    const corrected = await review(owner, unclosed.id, {
      action: 'corrected',
      reason: 'Phone battery died; confirmed with the client',
      start: { date: TODAY, minute: 720 },
      end: { date: TODAY, minute: 782 },
    });
    expect(corrected.statusCode).toBe(200);
    expect(corrected.json().data).toMatchObject({
      outcome: { state: 'reviewed', actualMinutes: 62, exceptions: [{ code: 'missingClockOut' }] },
      visit: { status: 'completed' },
      history: [
        { action: 'corrected', actualStart: `${TODAY} 12:00`, actualEnd: `${TODAY} 13:02` },
      ],
    });
    // The original evidence is untouched: still only the clock-in.
    const evidence = await ok(owner, 'GET', `/schedule/visits/${unclosed.id}/evidence`);
    expect(evidence.clock).toMatchObject([{ type: 'in', at: `${TODAY} 12:00` }]);

    expect(
      (
        await review(owner, short.id, {
          action: 'accepted',
          reason: 'Client asked to finish early',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await review(owner, missed.id, {
          action: 'notWorked',
          reason: 'Client cancelled at the door',
        })
      ).statusCode,
    ).toBe(200);
    expect(await queue(owner)).toEqual([]);
    expect((await queue(owner, 'reviewed')).map((item: { id: string }) => item.id)).toEqual([
      short.id,
      unclosed.id,
      missed.id,
    ]);

    // A later correction is added beside the first and counts instead.
    await review(owner, unclosed.id, {
      action: 'corrected',
      reason: 'Client’s note says 13:10',
      start: { date: TODAY, minute: 720 },
      end: { date: TODAY, minute: 790 },
    });
    const detail = await ok(owner, 'GET', `/verification/visits/${unclosed.id}`);
    expect(detail.outcome.actualMinutes).toBe(70);
    expect(detail.history).toHaveLength(2);
    expect(
      await h.count(`audit_log WHERE action = 'verification.review.created'`),
    ).toBeGreaterThanOrEqual(4);
  });

  it('gives timesheets the worked time of every finished visit', async () => {
    const { owner, carer, visits } = await setup([
      [540, 600],
      [660, 720],
    ]);
    await press(carer, visits[0].id, 'in', at(9));
    await press(carer, visits[0].id, 'out', at(10));
    h.clock.set(at(19));
    const worked = await h.operations.verification.reviews.worked(owner.tenantId, TODAY, TODAY);
    expect(worked).toMatchObject([
      { visitId: visits[0].id, actualMinutes: 60, state: 'clean', assignedAs: 'employee' },
      { visitId: visits[1].id, actualMinutes: null, state: 'needsReview' },
    ]);
  });

  it('refuses decisions that do not fit the evidence', async () => {
    const { owner, carer, visits } = await setup([
      [540, 600],
      [660, 720],
      [1200, 1260],
    ]);
    const [worked, none, later] = visits;
    await press(carer, worked.id, 'in', at(9));
    h.clock.set(at(19));
    const tries: Array<[string, object, string]> = [
      [worked.id, { action: 'notWorked', reason: 'x' }, 'VALIDATION_ERROR'],
      [worked.id, { action: 'accepted', reason: 'x' }, 'VALIDATION_ERROR'],
      [none.id, { action: 'accepted', reason: 'x' }, 'VALIDATION_ERROR'],
      [later.id, { action: 'notWorked', reason: 'x' }, 'VALIDATION_ERROR'],
      [
        worked.id,
        {
          action: 'corrected',
          reason: 'x',
          start: { date: TODAY, minute: 600 },
          end: { date: TODAY, minute: 540 },
        },
        'VALIDATION_ERROR',
      ],
      [
        worked.id,
        {
          action: 'corrected',
          reason: 'x',
          start: { date: TODAY, minute: 540 },
          end: { date: TODAY, minute: 1300 },
        },
        'VALIDATION_ERROR',
      ],
      [
        worked.id,
        {
          action: 'corrected',
          reason: 'x',
          start: { date: '2026-01-20', minute: 540 },
          end: { date: '2026-01-20', minute: 600 },
        },
        'VALIDATION_ERROR',
      ],
      [
        worked.id,
        {
          action: 'corrected',
          reason: ' ',
          start: { date: TODAY, minute: 540 },
          end: { date: TODAY, minute: 600 },
        },
        'VALIDATION_ERROR',
      ],
    ];
    for (const [id, body, expected] of tries) {
      const response = await review(owner, id, body);
      expect(
        response.statusCode === 200 ? 'OK' : response.json().error.code,
        JSON.stringify(body),
      ).toBe(expected);
    }
    const stale = await call(owner, 'POST', `/verification/visits/${none.id}/review`, {
      action: 'notWorked',
      reason: 'x',
      version: 1,
    });
    expect(stale.statusCode).toBe(422);
  });

  it('uses the agency tolerance', async () => {
    const { owner, carer, visits } = await setup([[540, 600]]);
    await press(carer, visits[0].id, 'in', at(9, 20));
    await press(carer, visits[0].id, 'out', at(10));
    h.clock.set(at(19));
    expect(await queue(owner)).toHaveLength(1);
    const settings = await ok(owner, 'GET', '/agency/settings');
    await ok(owner, 'PUT', '/agency/settings', { ...settings, visitToleranceMinutes: 30 });
    expect(await queue(owner)).toEqual([]);
  });

  it('refuses to alter a decision', async () => {
    for (const statement of [
      "UPDATE visit_reviews SET reason = 'x'",
      'DELETE FROM visit_reviews',
      'TRUNCATE visit_reviews',
    ]) {
      await expect(h.exec(statement)).rejects.toThrow(/append-only/);
    }
  });

  it('keeps agencies apart and checks permissions (G)', async () => {
    const mine = await setup([[540, 600]]);
    const theirs = await setup([[540, 600]]);
    h.clock.set(at(19));
    const id = theirs.visits[0].id;
    const body = { action: 'notWorked', reason: 'x', version: 1 };
    expect(await queue(mine.owner)).toHaveLength(1);
    expect(await code(mine.owner, 'GET', `/verification/visits/${id}`)).toBe('VALIDATION_ERROR');
    expect(await code(mine.owner, 'POST', `/verification/visits/${id}/review`, body)).toBe(
      'NOT_FOUND',
    );
    const scheduler = await h.join(mine.owner, `s@${mine.label}.test`, ['scheduler']);
    expect(await code(scheduler, 'GET', '/verification/exceptions')).toBe('OK');
    for (const [method, url, payload] of [
      ['GET', '/verification/exceptions'],
      ['GET', `/verification/visits/${mine.visits[0].id}`],
      ['POST', `/verification/visits/${mine.visits[0].id}/review`, body],
    ] as const) {
      expect(await code(mine.carer, method, url, payload)).toBe('FORBIDDEN');
    }
  });

  it('needs its own permission to record corrected times', async () => {
    const { owner, carer, visits, label } = await setup([
      [540, 600],
      [660, 720],
    ]);
    await press(carer, visits[0].id, 'in', at(9, 30));
    await press(carer, visits[0].id, 'out', at(10));
    h.clock.set(at(19));
    const reviewer = await h.join(owner, `r@${label}.test`, ['caregiver']);
    const url = `/identity/accounts/${reviewer.id}`;
    const { version } = await ok(owner, 'GET', url);
    await ok(owner, 'PUT', `${url}/grants`, {
      roles: ['caregiver'],
      extraPermissions: ['verification.exceptions.read', 'verification.exceptions.review'],
      version,
    });
    const correct = await review(reviewer, visits[0].id, {
      action: 'corrected',
      reason: 'x',
      start: { date: TODAY, minute: 540 },
      end: { date: TODAY, minute: 600 },
    });
    expect(correct.json().error.code).toBe('FORBIDDEN');
    expect(
      (await review(reviewer, visits[0].id, { action: 'accepted', reason: 'Fine' })).statusCode,
    ).toBe(200);
    expect(
      (await review(reviewer, visits[1].id, { action: 'notWorked', reason: 'Fine' })).statusCode,
    ).toBe(200);
  });

  it.runIf(concurrent)('records one decision when two people decide at once', async () => {
    const { owner, visits } = await setup([[540, 600]]);
    h.clock.set(at(19));
    const { visit } = await ok(owner, 'GET', `/verification/visits/${visits[0].id}`);
    const results = await Promise.all(
      ['First', 'Second'].map((reason) =>
        code(owner, 'POST', `/verification/visits/${visits[0].id}/review`, {
          action: 'notWorked',
          reason,
          version: visit.version,
        }),
      ),
    );
    expect(results.sort()).toEqual(['OK', 'OK']);
    // Both are kept, in order; the second simply counts.
    expect(await h.count(`visit_reviews WHERE visit_id = '${visits[0].id}'`)).toBe(2);
  });
});
