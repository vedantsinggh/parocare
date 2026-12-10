import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createHarness, engines, type Harness, type SignedIn } from './harness.js';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';

// The clock starts Saturday 2026-01-31 in Vancouver. With the default anchor of Monday
// 2026-01-05, the two-week period 2026-01-05 to 2026-01-18 is over.
const PERIOD = { startsOn: '2026-01-05', endsOn: '2026-01-18' };
const PAST = '2026-01-12';

describe.each(engines)('timesheets, billing and incidents on $engine', ({ open, concurrent }) => {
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

  /**
   * An agency with an employee and a contractor, and visits in a past period, made the way
   * the app makes them: scheduled ahead, then worked.
   */
  const setup = async () => {
    n += 1;
    const label = `hm${n}${concurrent ? 'p' : 'l'}`;
    h.clock.set(new Date('2026-01-01T17:00:00Z'));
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
    const people: Record<string, { id: string; actor: SignedIn }> = {};
    for (const [name, type, rate] of [
      ['Asha', 'employee', 2500],
      ['Priya', 'contractor', 4000],
    ] as const) {
      const email = `${name.toLowerCase()}@${label}.test`;
      const p = await ok(owner, 'POST', '/caregivers', {
        name,
        email,
        phone: null,
        status: 'active',
        skills: [],
        preferredWeeklyMinutes: null,
      });
      await ok(owner, 'POST', `/caregivers/${p.id}/engagements`, {
        type,
        startsOn: '2025-12-01',
        endsOn: null,
        payRateCents: rate,
      });
      await ok(owner, 'POST', `/caregivers/${p.id}/invitation`);
      await h.worker.drain();
      const actor = h.signedIn(
        await h.post('/api/v1/auth/invitations/accept', {
          token: h.mailer.tokenFor(email),
          name,
          password: 'correct-horse-battery',
        }),
      );
      people[name] = { id: p.id, actor };
    }
    const visit = async (
      date: string,
      start: number,
      end: number,
      who: 'Asha' | 'Priya' | null,
    ) => {
      const made = await ok(owner, 'POST', '/schedule/visits', {
        locationId: place.id,
        startMinute: start,
        endMinute: end,
        service: null,
        instructions: null,
        clientId: client.id,
        date,
        caregiverId: who === 'Asha' ? people.Asha!.id : null,
        overrideReason: null,
      });
      await code(owner, 'POST', '/schedule/publication', { date });
      if (who === 'Priya') {
        await ok(owner, 'POST', `/coverage/visits/${made.id}/offers`, {
          caregiverId: people.Priya!.id,
          deadlineMinutes: 60,
          message: null,
        });
        const [offer] = await ok(people.Priya!.actor, 'GET', '/me/offers');
        await ok(people.Priya!.actor, 'POST', `/me/offers/${offer.id}/accept`);
        await ok(owner, 'POST', `/coverage/offers/${offer.id}/confirm`);
      }
      return made;
    };
    const work = async (visitId: string, who: 'Asha' | 'Priya', from: Date, to: Date | null) => {
      h.clock.set(from);
      await ok(people[who]!.actor, 'POST', `/me/visits/${visitId}/clock-in`);
      if (to) {
        h.clock.set(to);
        await ok(people[who]!.actor, 'POST', `/me/visits/${visitId}/clock-out`);
      }
    };
    return { owner, client, place, people, visit, work, label };
  };

  /** A staff account holding only these extra permissions. */
  const withOnly = async (owner: SignedIn, email: string, extraPermissions: string[]) => {
    const person = await h.join(owner, email, ['caregiver']);
    const url = `/identity/accounts/${person.id}`;
    const { version } = await ok(owner, 'GET', url);
    await ok(owner, 'PUT', `${url}/grants`, { roles: ['caregiver'], extraPermissions, version });
    return person;
  };
  const message = async (actor: SignedIn, method: Method, url: string, payload?: object) =>
    (await call(actor, method, url, payload)).json().error?.message as string | undefined;

  /** 09:00 to 11:00 Vancouver on a date, as instants. */
  const morning = (date: string, startMinute = 540, minutes = 120) => {
    const base = Date.parse(`${date}T00:00:00Z`) + 8 * 3_600_000;
    return [
      new Date(base + startMinute * 60_000),
      new Date(base + (startMinute + minutes) * 60_000),
    ] as const;
  };
  const toToday = () => h.clock.set(new Date('2026-01-31T14:30:00Z'));

  beforeAll(async () => {
    h = await createHarness(open);
  });

  afterAll(async () => {
    await h.close();
  });

  describe('timesheets', () => {
    it('keeps employee and contractor pay apart and freezes it on approval', async () => {
      const w = await setup();
      const a = await w.visit(PAST, 540, 660, 'Asha');
      const p = await w.visit('2026-01-13', 540, 600, 'Priya');
      const missed = await w.visit('2026-01-14', 540, 600, 'Asha');
      await w.work(a.id, 'Asha', ...morning(PAST, 540, 120));
      await w.work(p.id, 'Priya', ...morning('2026-01-13', 540, 60));
      toToday();

      const [current, past] = await ok(w.owner, 'GET', '/timesheets');
      expect(current).toMatchObject({ startsOn: '2026-01-19', status: 'open' });
      expect(past).toMatchObject({ ...PERIOD, status: 'open', needsReview: 1, actualMinutes: 180 });

      // A visit still needs a decision, so nothing can be submitted.
      expect(await code(w.owner, 'POST', '/timesheets/submit', PERIOD)).toBe('VISITS_TO_REVIEW');
      const { visit } = await ok(w.owner, 'GET', `/verification/visits/${missed.id}`);
      await ok(w.owner, 'POST', `/verification/visits/${missed.id}/review`, {
        action: 'notWorked',
        reason: 'Client away',
        version: visit.version,
      });

      await ok(w.owner, 'POST', '/timesheets/submit', PERIOD);
      expect(await code(w.owner, 'POST', '/timesheets/submit', PERIOD)).toBe('ALREADY_SUBMITTED');
      const query = `/timesheets/period?startsOn=${PERIOD.startsOn}&endsOn=${PERIOD.endsOn}`;
      const submitted = await ok(w.owner, 'GET', query);
      expect(submitted.rows).toMatchObject([
        {
          name: 'Asha',
          engagement: 'employee',
          employeePayableMinutes: 120,
          contractorPayableMinutes: 0,
          payCents: 5000,
        },
        {
          name: 'Priya',
          engagement: 'contractor',
          employeePayableMinutes: 0,
          contractorPayableMinutes: 60,
          payCents: 4000,
        },
      ]);

      // Settled visits can no longer be reviewed.
      const settled = await ok(w.owner, 'GET', `/verification/visits/${a.id}`);
      expect(
        await message(w.owner, 'POST', `/verification/visits/${a.id}/review`, {
          action: 'accepted',
          reason: 'Checked',
          version: settled.visit.version,
        }),
      ).toMatch(/pay period/);

      // Someone who may submit may not approve.
      const submitter = await withOnly(w.owner, `s@${w.label}.test`, [
        'timesheets.periods.read',
        'timesheets.periods.submit',
      ]);
      expect(
        await code(submitter, 'POST', '/timesheets/approve', {
          ...PERIOD,
          version: submitted.version,
        }),
      ).toBe('FORBIDDEN');
      expect(
        await code(submitter, 'POST', '/timesheets/reopen', {
          ...PERIOD,
          version: submitted.version,
        }),
      ).toBe('FORBIDDEN');
      await ok(w.owner, 'POST', '/timesheets/approve', { ...PERIOD, version: submitted.version });

      // A later pay rise does not change what was approved.
      const [engagement] = await ok(w.owner, 'GET', `/caregivers/${w.people.Asha!.id}/engagements`);
      await ok(w.owner, 'PATCH', `/caregivers/${w.people.Asha!.id}/engagements/${engagement.id}`, {
        type: 'employee',
        startsOn: '2025-12-01',
        endsOn: null,
        payRateCents: 9900,
        version: engagement.version,
      });
      const approved = await ok(w.owner, 'GET', query);
      expect(approved.status).toBe('approved');
      expect(approved.rows.find((row: { name: string }) => row.name === 'Asha').payCents).toBe(
        5000,
      );
      expect(
        await code(w.owner, 'POST', '/timesheets/reopen', { ...PERIOD, version: approved.version }),
      ).toBe('CONFLICT');
      await expect(h.exec('UPDATE timesheet_lines SET pay_cents = 1')).rejects.toThrow(
        /append-only/,
      );
    });

    it('reopens a submitted period so a decision can change', async () => {
      const w = await setup();
      const a = await w.visit(PAST, 540, 660, 'Asha');
      await w.work(a.id, 'Asha', ...morning(PAST));
      toToday();
      await ok(w.owner, 'POST', '/timesheets/submit', PERIOD);
      const { version } = await ok(
        w.owner,
        'GET',
        `/timesheets/period?startsOn=${PERIOD.startsOn}&endsOn=${PERIOD.endsOn}`,
      );
      await ok(w.owner, 'POST', '/timesheets/reopen', { ...PERIOD, version });
      const { visit } = await ok(w.owner, 'GET', `/verification/visits/${a.id}`);
      expect(
        await code(w.owner, 'POST', `/verification/visits/${a.id}/review`, {
          action: 'accepted',
          reason: 'Checked',
          version: visit.version,
        }),
      ).toBe('OK');
      await ok(w.owner, 'POST', '/timesheets/submit', PERIOD);
    });

    it('refuses periods that are not real or not over', async () => {
      const w = await setup();
      toToday();
      expect(
        await code(w.owner, 'POST', '/timesheets/submit', {
          startsOn: '2026-01-06',
          endsOn: '2026-01-19',
        }),
      ).toBe('VALIDATION_ERROR');
      expect(
        await code(w.owner, 'POST', '/timesheets/submit', {
          startsOn: '2026-01-19',
          endsOn: '2026-02-01',
        }),
      ).toBe('VALIDATION_ERROR');
      const settings = await ok(w.owner, 'GET', '/agency/settings');
      expect(
        await code(w.owner, 'PUT', '/agency/settings', {
          ...settings,
          timesheetAnchor: '2026-01-06',
        }),
      ).toBe('VALIDATION_ERROR');
      await ok(w.owner, 'PUT', '/agency/settings', { ...settings, timesheetPeriod: 'semimonthly' });
      const [current] = await ok(w.owner, 'GET', '/timesheets');
      expect(current).toMatchObject({ startsOn: '2026-01-16', endsOn: '2026-01-31' });
    });

    it('shows pay only to those allowed to see it', async () => {
      const w = await setup();
      const a = await w.visit(PAST, 540, 660, 'Asha');
      await w.work(a.id, 'Asha', ...morning(PAST));
      toToday();
      const viewer = await h.join(w.owner, `v@${w.label}.test`, ['caregiver']);
      const url = `/identity/accounts/${viewer.id}`;
      const { version } = await ok(w.owner, 'GET', url);
      await ok(w.owner, 'PUT', `${url}/grants`, {
        roles: ['caregiver'],
        extraPermissions: [
          'timesheets.periods.read',
          'caregivers.engagements.read',
          'caregivers.engagements.update',
        ],
        version,
      });
      const detail = await ok(
        viewer,
        'GET',
        `/timesheets/period?startsOn=${PERIOD.startsOn}&endsOn=${PERIOD.endsOn}`,
      );
      expect(detail.rows[0]).toMatchObject({
        actualMinutes: 120,
        payRateCents: null,
        payCents: null,
      });
      const [engagement] = await ok(viewer, 'GET', `/caregivers/${w.people.Asha!.id}/engagements`);
      expect(engagement.payRateCents).toBeNull();
      // Editing an engagement without pay access keeps the rate that is there.
      await ok(viewer, 'PATCH', `/caregivers/${w.people.Asha!.id}/engagements/${engagement.id}`, {
        type: 'employee',
        startsOn: '2025-12-01',
        endsOn: null,
        payRateCents: null,
        version: engagement.version,
      });
      const [kept] = await ok(w.owner, 'GET', `/caregivers/${w.people.Asha!.id}/engagements`);
      expect(kept.payRateCents).toBe(2500);
    });
  });

  describe('billing', () => {
    const agreement = (over: object = {}) => ({
      basis: 'actual',
      rateCents: 3600,
      minimumMinutes: null,
      roundingMinutes: 15,
      taxBasisPoints: 500,
      startsOn: '2026-01-01',
      endsOn: null,
      notes: null,
      ...over,
    });

    it('drafts from settled actuals under the agreement, never twice (K)', async () => {
      const w = await setup();
      const a = await w.visit(PAST, 540, 660, 'Asha');
      const short = await w.visit('2026-01-13', 540, 660, 'Asha');
      const open = await w.visit('2026-01-14', 540, 660, 'Asha');
      await w.work(a.id, 'Asha', ...morning(PAST, 540, 112));
      await w.work(short.id, 'Asha', ...morning('2026-01-13', 540, 60));
      await w.work(open.id, 'Asha', morning('2026-01-14')[0], null);
      toToday();
      await ok(w.owner, 'POST', `/clients/${w.client.id}/agreements`, agreement());

      const range = { clientId: w.client.id, startsOn: '2026-01-01', endsOn: '2026-01-30' };
      const { draft, excluded } = await ok(w.owner, 'POST', '/billing/drafts', range);
      // 112 minutes rounds up to 120; the short visit needs a decision; the open one too.
      expect(draft).toMatchObject({
        number: 1,
        status: 'draft',
        billableMinutes: 120,
        subtotalCents: 7200,
        taxCents: 360,
        totalCents: 7560,
      });
      expect(excluded.map((item: { reason: string }) => item.reason)).toEqual([
        'Still needs a decision on the Visits page',
        'Still needs a decision on the Visits page',
      ]);
      const again = await call(w.owner, 'POST', '/billing/drafts', range);
      expect(again.json().error.message).toContain('needs a decision');

      // Once decided, the rest can be drafted, and nothing is billed twice.
      const { visit } = await ok(w.owner, 'GET', `/verification/visits/${short.id}`);
      await ok(w.owner, 'POST', `/verification/visits/${short.id}/review`, {
        action: 'accepted',
        reason: 'Client asked',
        version: visit.version,
      });
      const second = await ok(w.owner, 'POST', '/billing/drafts', range);
      expect(second.draft).toMatchObject({ number: 2, billableMinutes: 60 });
      expect(second.excluded.map((item: { reason: string }) => item.reason)).toContain(
        'Already on another draft',
      );

      // Voiding frees its visits; a ready draft keeps them.
      await ok(w.owner, 'POST', `/billing/drafts/${second.draft.id}/ready`, { version: 1 });
      await ok(w.owner, 'POST', `/billing/drafts/${draft.id}/void`, {
        reason: 'Wrong range',
        version: draft.version,
      });
      const third = await ok(w.owner, 'POST', '/billing/drafts', range);
      expect(third.draft).toMatchObject({ number: 3, billableMinutes: 120 });
      const detail = await ok(w.owner, 'GET', `/billing/drafts/${draft.id}`);
      expect(detail).toMatchObject({ status: 'void', voidReason: 'Wrong range' });
      expect(detail.lines.every((line: { live: boolean }) => !line.live)).toBe(true);
    }, 30_000);

    it('drafts hours without amounts while no rate is agreed', async () => {
      const w = await setup();
      const a = await w.visit(PAST, 540, 660, 'Asha');
      await w.work(a.id, 'Asha', ...morning(PAST));
      toToday();
      await ok(
        w.owner,
        'POST',
        `/clients/${w.client.id}/agreements`,
        agreement({ rateCents: null, basis: 'scheduled' }),
      );
      const { draft } = await ok(w.owner, 'POST', '/billing/drafts', {
        clientId: w.client.id,
        startsOn: '2026-01-01',
        endsOn: '2026-01-30',
      });
      expect(draft).toMatchObject({ billableMinutes: 120, subtotalCents: null, totalCents: null });
    });

    it('refuses overlapping agreements and impossible ranges', async () => {
      const w = await setup();
      toToday();
      await ok(
        w.owner,
        'POST',
        `/clients/${w.client.id}/agreements`,
        agreement({ endsOn: '2026-01-31' }),
      );
      expect(
        await code(
          w.owner,
          'POST',
          `/clients/${w.client.id}/agreements`,
          agreement({ startsOn: '2026-01-31' }),
        ),
      ).toBe('AGREEMENTS_OVERLAP');
      expect(
        await code(
          w.owner,
          'POST',
          `/clients/${w.client.id}/agreements`,
          agreement({ startsOn: '2026-02-01' }),
        ),
      ).toBe('OK');
      const draft = (over: object) =>
        code(w.owner, 'POST', '/billing/drafts', {
          clientId: w.client.id,
          startsOn: '2026-01-01',
          endsOn: '2026-01-20',
          ...over,
        });
      expect(
        await message(w.owner, 'POST', '/billing/drafts', {
          clientId: w.client.id,
          startsOn: '2026-01-01',
          endsOn: '2026-01-31',
        }),
      ).toMatch(/2026-01-30|30 Jan 2026/);
      expect(await draft({ endsOn: '2025-12-01' })).toBe('VALIDATION_ERROR');
      expect(await draft({})).toBe('VALIDATION_ERROR');
      expect(await draft({ startsOn: '2025-09-01' })).toBe('VALIDATION_ERROR');
    });

    it.runIf(concurrent)(
      'numbers drafts once and bills a visit once under concurrency',
      async () => {
        const w = await setup();
        const a = await w.visit(PAST, 540, 660, 'Asha');
        await w.work(a.id, 'Asha', ...morning(PAST));
        toToday();
        await ok(w.owner, 'POST', `/clients/${w.client.id}/agreements`, agreement());
        const range = { clientId: w.client.id, startsOn: '2026-01-01', endsOn: '2026-01-30' };
        const results = await Promise.all(
          [1, 2, 3].map(() => code(w.owner, 'POST', '/billing/drafts', range)),
        );
        expect(results.filter((result) => result === 'OK')).toHaveLength(1);
        expect(await h.count(`invoice_draft_lines WHERE visit_id = '${a.id}' AND live`)).toBe(1);
      },
    );
  });

  describe('incidents', () => {
    it('records, numbers, follows and resolves an incident with its timeline', async () => {
      const w = await setup();
      toToday();
      const scheduler = await h.join(w.owner, `s@${w.label}.test`, ['scheduler']);
      const base = {
        summary: 'Late arrival',
        description: 'Family called',
        severity: 'medium',
        ownerId: scheduler.id,
        clientId: w.client.id,
        caregiverId: w.people.Asha!.id,
        visitId: null,
      };
      const first = await ok(w.owner, 'POST', '/incidents', base);
      const second = await ok(w.owner, 'POST', '/incidents', {
        ...base,
        ownerId: null,
        severity: 'low',
      });
      expect([first.number, second.number]).toEqual([1, 2]);
      const titles = (await ok(scheduler, 'GET', '/notifications')).map(
        (item: { title: string }) => item.title,
      );
      expect(titles).toContain('Incident INC-1 is yours');

      await ok(scheduler, 'POST', `/incidents/${first.id}/entries`, {
        kind: 'action',
        body: 'Apologised to the family',
      });
      const changed = await ok(w.owner, 'PATCH', `/incidents/${first.id}`, {
        ...base,
        severity: 'high',
        version: first.version,
      });
      expect(
        await code(scheduler, 'POST', `/incidents/${first.id}/resolve`, {
          resolution: 'Coached',
          version: first.version,
        }),
      ).toBe('CONFLICT');
      const helper = await withOnly(w.owner, `r@${w.label}.test`, [
        'incidents.records.read',
        'incidents.records.update',
      ]);
      expect(
        await code(helper, 'POST', `/incidents/${first.id}/resolve`, {
          resolution: 'x',
          version: changed.version,
        }),
      ).toBe('FORBIDDEN');
      const resolved = await ok(scheduler, 'POST', `/incidents/${first.id}/resolve`, {
        resolution: 'Coached the caregiver',
        version: changed.version,
      });
      expect(resolved).toMatchObject({ status: 'resolved', resolution: 'Coached the caregiver' });
      expect(resolved.timeline.map((entry: { kind: string }) => entry.kind)).toEqual([
        'created',
        'action',
        'severity',
        'resolved',
      ]);
      const reopened = await ok(w.owner, 'POST', `/incidents/${first.id}/reopen`, {
        reason: 'Family called again',
        version: resolved.version,
      });
      expect(reopened.status).toBe('open');
      const list = await ok(w.owner, 'GET', '/incidents?status=open');
      expect(list.map((item: { number: number }) => item.number)).toEqual([2, 1]);
      await expect(h.exec('DELETE FROM incident_entries')).rejects.toThrow(/append-only/);
    });

    it('links only to this agency’s records and active staff', async () => {
      const w = await setup();
      const other = await setup();
      toToday();
      const base = {
        summary: 'x',
        description: null,
        severity: 'low',
        ownerId: null,
        clientId: null,
        caregiverId: null,
        visitId: null,
      };
      for (const over of [
        { clientId: other.client.id },
        { caregiverId: other.people.Asha!.id },
        { ownerId: other.owner.id },
        { ownerId: w.people.Asha!.actor.id },
      ]) {
        expect(
          await code(w.owner, 'POST', '/incidents', { ...base, ...over }),
          JSON.stringify(over),
        ).toBe('VALIDATION_ERROR');
      }
    });
  });

  it('keeps agencies apart and denies each route without permission (G)', async () => {
    const mine = await setup();
    const theirs = await setup();
    const a = await theirs.visit(PAST, 540, 660, 'Asha');
    await theirs.work(a.id, 'Asha', ...morning(PAST));
    toToday();
    const agreed = await ok(theirs.owner, 'POST', `/clients/${theirs.client.id}/agreements`, {
      basis: 'actual',
      rateCents: 3600,
      minimumMinutes: null,
      roundingMinutes: null,
      taxBasisPoints: null,
      startsOn: '2026-01-01',
      endsOn: null,
      notes: null,
    });
    const { draft } = await ok(theirs.owner, 'POST', '/billing/drafts', {
      clientId: theirs.client.id,
      startsOn: '2026-01-01',
      endsOn: '2026-01-30',
    });
    const incident = await ok(theirs.owner, 'POST', '/incidents', {
      summary: 'x',
      description: null,
      severity: 'low',
      ownerId: null,
      clientId: null,
      caregiverId: null,
      visitId: null,
    });
    const foreign: Array<[Method, string, object?]> = [
      [
        'PATCH',
        `/billing/agreements/${agreed.id}`,
        {
          basis: 'actual',
          rateCents: 1,
          minimumMinutes: null,
          roundingMinutes: null,
          taxBasisPoints: null,
          startsOn: '2026-01-01',
          endsOn: null,
          notes: null,
          version: 1,
        },
      ],
      ['GET', `/billing/drafts/${draft.id}`],
      ['POST', `/billing/drafts/${draft.id}/ready`, { version: 1 }],
      ['POST', `/billing/drafts/${draft.id}/void`, { reason: 'x', version: 1 }],
      [
        'POST',
        `/clients/${theirs.client.id}/agreements`,
        {
          basis: 'actual',
          rateCents: null,
          minimumMinutes: null,
          roundingMinutes: null,
          taxBasisPoints: null,
          startsOn: '2027-01-01',
          endsOn: null,
          notes: null,
        },
      ],
      [
        'POST',
        '/billing/drafts',
        { clientId: theirs.client.id, startsOn: '2026-01-01', endsOn: '2026-01-30' },
      ],
      ['GET', `/incidents/${incident.id}`],
      [
        'PATCH',
        `/incidents/${incident.id}`,
        {
          summary: 'x',
          description: null,
          severity: 'low',
          ownerId: null,
          clientId: null,
          caregiverId: null,
          visitId: null,
          version: 1,
        },
      ],
      ['POST', `/incidents/${incident.id}/entries`, { kind: 'note', body: 'x' }],
      ['POST', `/incidents/${incident.id}/resolve`, { resolution: 'x', version: 1 }],
    ];
    for (const [method, url, body] of foreign) {
      expect((await call(mine.owner, method, url, body)).statusCode, `${method} ${url}`).toBe(404);
    }
    expect(await ok(mine.owner, 'GET', '/billing/drafts')).toEqual([]);
    expect(await ok(mine.owner, 'GET', '/billing/agreements')).toEqual([]);
    expect(await ok(mine.owner, 'GET', '/incidents')).toEqual([]);
    const [period] = (await ok(mine.owner, 'GET', '/timesheets')).filter(
      (item: { startsOn: string }) => item.startsOn === PERIOD.startsOn,
    );
    expect(period).toMatchObject({ caregivers: 0, actualMinutes: 0 });

    const carer = mine.people.Asha!.actor;
    const denied: Array<[Method, string, object?]> = [
      ...foreign,
      ['GET', '/timesheets'],
      ['GET', `/timesheets/period?startsOn=${PERIOD.startsOn}&endsOn=${PERIOD.endsOn}`],
      ['POST', '/timesheets/submit', PERIOD],
      ['POST', '/timesheets/approve', { ...PERIOD, version: 1 }],
      ['POST', '/timesheets/reopen', { ...PERIOD, version: 1 }],
      ['GET', '/billing/agreements'],
      ['GET', '/billing/drafts'],
      ['GET', '/incidents'],
      [
        'POST',
        '/incidents',
        {
          summary: 'x',
          description: null,
          severity: 'low',
          ownerId: null,
          clientId: null,
          caregiverId: null,
          visitId: null,
        },
      ],
      ['POST', `/incidents/${incident.id}/reopen`, { reason: 'x', version: 1 }],
    ];
    for (const [method, url, body] of denied) {
      expect((await call(carer, method, url, body)).statusCode, `${method} ${url}`).toBe(403);
    }
  }, 30_000);
});
