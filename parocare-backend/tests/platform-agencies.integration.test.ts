import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DomainError } from '../src/shared/errors/domain-error.js';
import type { OperatorPrincipal } from '../src/shared/http/actor.js';
import { failure } from '../src/shared/http/response.js';
import { PlatformPermission } from '../src/shared/auth/permissions.js';
import { auditLogTable } from '../src/database/platform.tables.js';
import { agenciesTable } from '../src/database/agencies.table.js';
import {
  sessionsTable,
  usersTable,
  userRolesTable,
} from '../src/modules/identity/infrastructure/tables.js';
import { caregiversTable } from '../src/modules/caregivers/infrastructure/tables.js';
import { visitsTable } from '../src/modules/scheduling/infrastructure/tables.js';
import {
  timesheetLinesTable,
  timesheetPeriodsTable,
} from '../src/modules/timesheets/infrastructure/tables.js';
import { registerAgencyCreationRoutes } from '../src/modules/platform/presentation/agency-creation.routes.js';
import { registerAgencyDirectoryRoutes } from '../src/modules/platform/presentation/agency-directory.routes.js';
import { registerAgencyLifecycleRoutes } from '../src/modules/platform/presentation/agency-lifecycle.routes.js';
import { seedDemo } from '../src/scripts/seed-demo.js';
import {
  createHarness,
  engines,
  ORIGIN,
  PASSWORD,
  type Harness,
} from './harness.js';
import { FakeHasher, RecordingLogger } from './fakes.js';

function restrictedLifecycleApp(
  h: Harness,
  permissions: readonly string[],
): FastifyInstance {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('operator', null);
  app.addHook('onRequest', async (request) => {
    request.operator = { operatorId: randomUUID(), permissions };
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof DomainError) {
      return reply
        .status(error.statusCode)
        .send(failure(request.id, error.code, error.message));
    }
    return reply.status(500).send(failure(request.id, 'INTERNAL', 'Internal server error'));
  });
  registerAgencyLifecycleRoutes(app, h.platform.agencyLifecycle);
  return app;
}

describe.each(engines)('platform agency directory on $engine', ({ open, concurrent }) => {
  let h: Harness;
  let operatorHeaders: { authorization: string };
  let operatorId: string;
  let logger: RecordingLogger;

  beforeEach(async () => {
    logger = new RecordingLogger();
    h = await createHarness(open, {}, logger);
    operatorId = await h.identity.provisioning.createOperator({
      email: 'ops@directory.test',
      name: 'Directory Operator',
      password: PASSWORD,
    });
    const login = await h.post('/api/platform/v1/auth/login', {
      email: 'ops@directory.test',
      password: PASSWORD,
    });
    expect(login.statusCode).toBe(200);
    operatorHeaders = {
      authorization: `Bearer ${login.json().data.accessToken as string}`,
    };
  });

  afterEach(async () => {
    await h.close();
  });

  async function createAgency(name: string): Promise<string> {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const result = await h.identity.provisioning.createAgency({
      agencyName: name,
      ownerEmail: `owner-${slug}@directory.test`,
      ownerName: 'Agency Owner',
      password: PASSWORD,
    });
    return result.agencyId;
  }

  async function get(url: string) {
    return h.app.inject({ method: 'GET', url, headers: operatorHeaders });
  }

  async function lifecycleRequest(
    action: 'suspend' | 'activate',
    agencyId: string,
    expectedVersion: number,
    requestId = randomUUID(),
    headers = operatorHeaders,
  ) {
    return h.post(
      `/api/platform/v1/agencies/${agencyId}/${action}`,
      { expectedVersion },
      { headers: { ...headers, 'x-request-id': requestId } },
    );
  }

  async function createAgencyRequest(
    payload: object,
    requestId = randomUUID(),
    headers = operatorHeaders,
  ) {
    return h.post('/api/platform/v1/agencies', payload, {
      headers: { ...headers, 'x-request-id': requestId },
    });
  }

  it('returns multiple agencies with only approved directory fields', async () => {
    await createAgency('Cedar Care');
    await createAgency('Birch Support');

    const response = await get('/api/platform/v1/agencies');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      success: true,
      pagination: { page: 1, pageSize: 20, totalItems: 2 },
    });
    for (const agency of response.json().data as object[]) {
      expect(Object.keys(agency).sort()).toEqual(
        ['createdAt', 'id', 'name', 'status', 'updatedAt', 'version'].sort(),
      );
    }
  });

  it('uses SQL pagination with an accurate count and stable ordering across pages', async () => {
    const olderIds: string[] = [];
    const newerIds: string[] = [];
    for (const name of ['First Agency', 'Second Agency', 'Third Agency']) {
      olderIds.push(await createAgency(name));
    }
    h.clock.advance(1_000);
    for (const name of ['Fourth Agency', 'Fifth Agency']) {
      newerIds.push(await createAgency(name));
    }
    const expectedOrder = [...newerIds.sort().reverse(), ...olderIds.sort().reverse()];

    const pages = await Promise.all([
      get('/api/platform/v1/agencies?page=1&limit=2'),
      get('/api/platform/v1/agencies?page=2&limit=2'),
      get('/api/platform/v1/agencies?page=3&limit=2'),
    ]);

    expect(pages.map((page) => page.statusCode)).toEqual([200, 200, 200]);
    const pageData = pages.map((page) => page.json());
    expect(pageData.map((page) => page.pagination.totalItems)).toEqual([5, 5, 5]);
    expect(pageData.map((page) => page.data.length)).toEqual([2, 2, 1]);
    expect(pageData.flatMap((page) => page.data.map((agency: { id: string }) => agency.id))).toEqual(
      expectedOrder,
    );
  });

  it('searches only agency names and trims the search query', async () => {
    await createAgency('Cedar Care');
    await createAgency('Maple Support');

    const response = await get('/api/platform/v1/agencies?search=%20Cedar%20');

    expect(response.statusCode).toBe(200);
    expect(response.json().data.map((agency: { name: string }) => agency.name)).toEqual([
      'Cedar Care',
    ]);
    expect(response.json().pagination.totalItems).toBe(1);
  });

  it('filters active and suspended agencies', async () => {
    const activeId = await createAgency('Active Agency');
    const suspendedId = await createAgency('Suspended Agency');
    await h.exec(`UPDATE agencies SET status = 'suspended' WHERE id = '${suspendedId}'`);

    const active = await get('/api/platform/v1/agencies?status=active');
    const suspended = await get('/api/platform/v1/agencies?status=suspended');

    expect(active.json().data.map((agency: { id: string }) => agency.id)).toEqual([activeId]);
    expect(suspended.json().data.map((agency: { id: string }) => agency.id)).toEqual([
      suspendedId,
    ]);
  });

  it('returns only the approved agency detail fields', async () => {
    const id = await createAgency('Detail Agency');

    const response = await get(`/api/platform/v1/agencies/${id}`);

    expect(response.statusCode).toBe(200);
    expect(Object.keys(response.json().data).sort()).toEqual(
      ['createdAt', 'id', 'name', 'status', 'updatedAt', 'updatedBy', 'version'].sort(),
    );
    expect(response.json().data).toMatchObject({ id, name: 'Detail Agency', status: 'active' });
  });

  it('returns the established not-found response for an unknown agency', async () => {
    const response = await get(`/api/platform/v1/agencies/${randomUUID()}`);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      success: false,
      error: { code: 'NOT_FOUND' },
    });
  });

  it('rejects a restricted OperatorPrincipal on both directory routes', async () => {
    const id = await createAgency('Restricted Agency');
    const restricted: OperatorPrincipal = { operatorId: randomUUID(), permissions: [] };
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest('operator', null);
    app.addHook('onRequest', async (request) => {
      request.operator = restricted;
    });
    app.setErrorHandler((error, request, reply) => {
      if (error instanceof DomainError) {
        return reply
          .status(error.statusCode)
          .send(failure(request.id, error.code, error.message));
      }
      return reply.status(500).send(failure(request.id, 'INTERNAL', 'Internal server error'));
    });
    registerAgencyDirectoryRoutes(app, h.platform.agencyDirectory);

    try {
      const directory = await app.inject({ method: 'GET', url: '/api/platform/v1/agencies' });
      const details = await app.inject({
        method: 'GET',
        url: `/api/platform/v1/agencies/${id}`,
      });

      expect(directory.statusCode).toBe(403);
      expect(directory.json().error.code).toBe('FORBIDDEN');
      expect(details.statusCode).toBe(403);
      expect(details.json().error.code).toBe('FORBIDDEN');
    } finally {
      await app.close();
    }
  });

  it('does not accept an agency access token on platform routes', async () => {
    const agency = await h.agency('audience-check');

    const response = await h.app.inject({
      method: 'GET',
      url: '/api/platform/v1/agencies',
      headers: agency.headers,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('suspends and activates agencies with operator-attributed audit events', async () => {
    const agency = await h.agency('lifecycle-transition');
    const suspendRequestId = randomUUID();
    const suspended = await lifecycleRequest(
      'suspend',
      agency.tenantId,
      1,
      suspendRequestId,
    );

    expect(suspended.statusCode).toBe(200);
    expect(suspended.json().meta.requestId).toBe(suspendRequestId);
    expect(Object.keys(suspended.json().data).sort()).toEqual(
      ['id', 'name', 'status', 'updatedAt', 'updatedBy', 'version'].sort(),
    );
    expect(suspended.json().data).toMatchObject({
      id: agency.tenantId,
      status: 'suspended',
      updatedBy: operatorId,
      version: 2,
    });

    const listedWhileSuspended = await get('/api/platform/v1/agencies');
    const detailedWhileSuspended = await get(
      `/api/platform/v1/agencies/${agency.tenantId}`,
    );
    expect(listedWhileSuspended.json().data[0]).toMatchObject({
      id: agency.tenantId,
      status: 'suspended',
      version: 2,
    });
    expect(detailedWhileSuspended.json().data).toMatchObject({
      id: agency.tenantId,
      status: 'suspended',
      updatedBy: operatorId,
      version: 2,
    });

    h.clock.advance(1_000);
    const activateRequestId = randomUUID();
    const activated = await lifecycleRequest(
      'activate',
      agency.tenantId,
      2,
      activateRequestId,
    );

    expect(activated.statusCode).toBe(200);
    expect(activated.json().meta.requestId).toBe(activateRequestId);
    expect(activated.json().data).toMatchObject({
      id: agency.tenantId,
      status: 'active',
      updatedBy: operatorId,
      version: 3,
    });
    expect(Date.parse(activated.json().data.updatedAt)).toBeGreaterThan(
      Date.parse(suspended.json().data.updatedAt),
    );

    const [suspendAudit] = await h.context
      .current()
      .select()
      .from(auditLogTable)
      .where(eq(auditLogTable.action, 'platform.agency.suspended'));
    const [activateAudit] = await h.context
      .current()
      .select()
      .from(auditLogTable)
      .where(eq(auditLogTable.action, 'platform.agency.activated'));
    expect(suspendAudit).toMatchObject({
      tenantId: agency.tenantId,
      actorId: operatorId,
      action: 'platform.agency.suspended',
      entityType: 'agency',
      entityId: agency.tenantId,
      requestId: suspendRequestId,
    });
    expect(activateAudit).toMatchObject({
      tenantId: agency.tenantId,
      actorId: operatorId,
      action: 'platform.agency.activated',
      entityType: 'agency',
      entityId: agency.tenantId,
      requestId: activateRequestId,
    });

    const listedAfterActivation = await get('/api/platform/v1/agencies');
    const detailedAfterActivation = await get(
      `/api/platform/v1/agencies/${agency.tenantId}`,
    );
    expect(listedAfterActivation.json().data[0]).toMatchObject({
      id: agency.tenantId,
      status: 'active',
      version: 3,
    });
    expect(detailedAfterActivation.json().data).toMatchObject({
      id: agency.tenantId,
      status: 'active',
      updatedBy: operatorId,
      version: 3,
    });
  });

  it('rejects stale lifecycle versions with the established conflict response', async () => {
    const agency = await h.agency('lifecycle-stale');
    expect((await lifecycleRequest('suspend', agency.tenantId, 1)).statusCode).toBe(200);

    const response = await lifecycleRequest('activate', agency.tenantId, 1);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      success: false,
      error: { code: 'CONFLICT' },
    });
    expect(await h.count("audit_log WHERE action = 'platform.agency.activated'")).toBe(0);
  });

  it('returns the standard not-found response for lifecycle operations on unknown agencies', async () => {
    const response = await lifecycleRequest('suspend', randomUUID(), 1);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      success: false,
      error: { code: 'NOT_FOUND' },
    });
  });

  it('requires the exact suspend and activate permissions', async () => {
    const agency = await h.agency('lifecycle-restricted');
    const suspendApp = restrictedLifecycleApp(h, [PlatformPermission.agencies.activate]);
    const activateApp = restrictedLifecycleApp(h, [PlatformPermission.agencies.suspend]);

    try {
      const suspend = await suspendApp.inject({
        method: 'POST',
        url: `/api/platform/v1/agencies/${agency.tenantId}/suspend`,
        payload: { expectedVersion: 1 },
      });
      const activate = await activateApp.inject({
        method: 'POST',
        url: `/api/platform/v1/agencies/${agency.tenantId}/activate`,
        payload: { expectedVersion: 1 },
      });

      expect(suspend.statusCode).toBe(403);
      expect(suspend.json().error.code).toBe('FORBIDDEN');
      expect(activate.statusCode).toBe(403);
      expect(activate.json().error.code).toBe('FORBIDDEN');
      expect(await h.count("audit_log WHERE action LIKE 'platform.agency.%'")).toBe(0);
    } finally {
      await suspendApp.close();
      await activateApp.close();
    }
  });

  it('does not accept an agency access token on either lifecycle route', async () => {
    const agency = await h.agency('lifecycle-token');
    const responses = await Promise.all([
      lifecycleRequest('suspend', agency.tenantId, 1, randomUUID(), agency.headers),
      lifecycleRequest('activate', agency.tenantId, 1, randomUUID(), agency.headers),
    ]);

    expect(responses.map((response) => response.statusCode)).toEqual([401, 401]);
    expect(responses.map((response) => response.json().error.code)).toEqual([
      'UNAUTHENTICATED',
      'UNAUTHENTICATED',
    ]);
    expect((await get(`/api/platform/v1/agencies/${agency.tenantId}`)).json().data).toMatchObject({
      status: 'active',
      version: 1,
    });
  });

  it('treats repeated lifecycle transitions as no-ops without duplicate audit events', async () => {
    const agency = await h.agency('lifecycle-idempotent');

    expect((await lifecycleRequest('activate', agency.tenantId, 1)).json().data.version).toBe(1);
    expect((await lifecycleRequest('suspend', agency.tenantId, 1)).json().data.version).toBe(2);
    expect((await lifecycleRequest('suspend', agency.tenantId, 2)).json().data.version).toBe(2);
    expect((await lifecycleRequest('activate', agency.tenantId, 2)).json().data.version).toBe(3);
    expect((await lifecycleRequest('activate', agency.tenantId, 3)).json().data.version).toBe(3);

    expect(await h.count("audit_log WHERE action = 'platform.agency.suspended'")).toBe(1);
    expect(await h.count("audit_log WHERE action = 'platform.agency.activated'")).toBe(1);
  });

  it.skipIf(!concurrent)(
    'does not silently overwrite concurrent conflicting lifecycle updates',
    async () => {
      const agency = await h.agency('lifecycle-concurrent');
      const responses = await Promise.all([
        lifecycleRequest('suspend', agency.tenantId, 1),
        lifecycleRequest('suspend', agency.tenantId, 1),
      ]);

      expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
      const detail = await get(`/api/platform/v1/agencies/${agency.tenantId}`);
      expect(detail.statusCode).toBe(200);
      expect(detail.json().data.version).toBe(2);
      expect(await h.count("audit_log WHERE action LIKE 'platform.agency.%'")).toBe(1);
    },
  );

  it('rejects invalid lifecycle versions and caller-supplied operator or tenant IDs', async () => {
    const agency = await h.agency('lifecycle-input');
    const invalidVersion = await h.post(
      `/api/platform/v1/agencies/${agency.tenantId}/suspend`,
      { expectedVersion: 0 },
      { headers: operatorHeaders },
    );
    const suppliedIdentity = await h.post(
      `/api/platform/v1/agencies/${agency.tenantId}/suspend`,
      { expectedVersion: 1, operatorId: randomUUID(), tenantId: randomUUID() },
      { headers: operatorHeaders },
    );

    expect(invalidVersion.statusCode).toBe(422);
    expect(suppliedIdentity.statusCode).toBe(422);
    expect((await get(`/api/platform/v1/agencies/${agency.tenantId}`)).json().data).toMatchObject({
      status: 'active',
      version: 1,
    });
  });

  it('blocks protected access and refresh while suspended, then allows fresh login after activation', async () => {
    const owner = await h.agency('lifecycle-auth');
    expect((await h.app.inject({
      method: 'GET',
      url: '/api/v1/identity/accounts',
      headers: owner.headers,
    })).statusCode).toBe(200);

    expect((await lifecycleRequest('suspend', owner.tenantId, 1)).statusCode).toBe(200);
    expect((await h.app.inject({
      method: 'GET',
      url: '/api/v1/identity/accounts',
      headers: owner.headers,
    })).statusCode).toBe(401);
    const refresh = await h.post('/api/v1/auth/refresh', undefined, {
      cookies: { parocare_refresh: owner.cookie },
    });
    expect(refresh.statusCode).toBe(401);
    expect((await h.post('/api/v1/auth/login', {
      email: 'owner@lifecycle-auth.test',
      password: PASSWORD,
    })).statusCode).toBe(401);

    expect((await lifecycleRequest('activate', owner.tenantId, 2)).statusCode).toBe(200);
    const freshLogin = await h.post('/api/v1/auth/login', {
      email: 'owner@lifecycle-auth.test',
      password: PASSWORD,
    });
    expect(freshLogin.statusCode).toBe(200);
    const freshHeaders = {
      authorization: `Bearer ${freshLogin.json().data.accessToken as string}`,
    };
    expect((await h.app.inject({
      method: 'GET',
      url: '/api/v1/identity/accounts',
      headers: freshHeaders,
    })).statusCode).toBe(200);
  });

  it('preserves tenant accounts, roles, sessions, visits, and approved timesheets across transitions', async () => {
    h.clock.set(new Date('2026-12-01T09:00:00.000Z'));
    const seed = await seedDemo(h.context, {
      now: h.clock.now(),
      agencyName: 'Lifecycle Retention',
      ownerEmail: 'owner@lifecycle-retention.test',
      password: PASSWORD,
      emailFor: (name) => `${name}@lifecycle-retention.test`,
      passwords: new FakeHasher(),
    });
    const owner = await h.login('owner@lifecycle-retention.test');
    const db = h.context.current();
    const [caregiver] = await db
      .select({ id: caregiversTable.id })
      .from(caregiversTable)
      .where(eq(caregiversTable.tenantId, seed.agencyId))
      .limit(1);
    expect(caregiver).toBeDefined();
    const periodId = randomUUID();
    const now = h.clock.now();
    await db.insert(timesheetPeriodsTable).values({
      id: periodId,
      tenantId: seed.agencyId,
      startsOn: '2026-11-16',
      endsOn: '2026-11-29',
      status: 'approved',
      submittedAt: now,
      submittedBy: owner.id,
      approvedAt: now,
      approvedBy: owner.id,
      createdAt: now,
      updatedAt: now,
      createdBy: owner.id,
      updatedBy: owner.id,
      deletedAt: null,
      deletedBy: null,
      version: 1,
    });
    await db.insert(timesheetLinesTable).values({
      id: randomUUID(),
      tenantId: seed.agencyId,
      periodId,
      caregiverId: caregiver!.id,
      engagement: 'contractor',
      visits: 1,
      scheduledMinutes: 60,
      actualMinutes: 60,
      payableMinutes: 60,
      payRateCents: 5000,
      payCents: 5000,
      createdAt: now,
      updatedAt: now,
      createdBy: owner.id,
      updatedBy: owner.id,
      deletedAt: null,
      deletedBy: null,
      version: 1,
    });

    const stable = (rows: object[]) => rows.map((row) => JSON.stringify(row)).sort();
    const snapshot = async () => {
      const [
        users,
        roles,
        sessions,
        visits,
        periods,
        lines,
      ] = await Promise.all([
        db.select({
          id: usersTable.id,
          status: usersTable.status,
          updatedBy: usersTable.updatedBy,
          updatedAt: usersTable.updatedAt,
          version: usersTable.version,
          deletedAt: usersTable.deletedAt,
        }).from(usersTable).where(eq(usersTable.tenantId, seed.agencyId)),
        db.select({
          tenantId: userRolesTable.tenantId,
          userId: userRolesTable.userId,
          role: userRolesTable.role,
        }).from(userRolesTable).where(eq(userRolesTable.tenantId, seed.agencyId)),
        db.select({
          id: sessionsTable.id,
          subjectId: sessionsTable.subjectId,
          audience: sessionsTable.audience,
          familyId: sessionsTable.familyId,
          tokenHash: sessionsTable.tokenHash,
          createdAt: sessionsTable.createdAt,
          expiresAt: sessionsTable.expiresAt,
          rotatedAt: sessionsTable.rotatedAt,
          revokedAt: sessionsTable.revokedAt,
        }).from(sessionsTable).where(eq(sessionsTable.subjectId, owner.id)),
        db.select({
          id: visitsTable.id,
          status: visitsTable.status,
          updatedBy: visitsTable.updatedBy,
          updatedAt: visitsTable.updatedAt,
          version: visitsTable.version,
          deletedAt: visitsTable.deletedAt,
        }).from(visitsTable).where(eq(visitsTable.tenantId, seed.agencyId)),
        db.select({
          id: timesheetPeriodsTable.id,
          status: timesheetPeriodsTable.status,
          updatedBy: timesheetPeriodsTable.updatedBy,
          updatedAt: timesheetPeriodsTable.updatedAt,
          version: timesheetPeriodsTable.version,
          deletedAt: timesheetPeriodsTable.deletedAt,
        }).from(timesheetPeriodsTable).where(eq(timesheetPeriodsTable.tenantId, seed.agencyId)),
        db.select({
          id: timesheetLinesTable.id,
          visits: timesheetLinesTable.visits,
          scheduledMinutes: timesheetLinesTable.scheduledMinutes,
          actualMinutes: timesheetLinesTable.actualMinutes,
          payableMinutes: timesheetLinesTable.payableMinutes,
          payRateCents: timesheetLinesTable.payRateCents,
          payCents: timesheetLinesTable.payCents,
          updatedBy: timesheetLinesTable.updatedBy,
          version: timesheetLinesTable.version,
          deletedAt: timesheetLinesTable.deletedAt,
        }).from(timesheetLinesTable).where(eq(timesheetLinesTable.tenantId, seed.agencyId)),
      ]);
      return {
        users: stable(users),
        roles: stable(roles),
        sessions: stable(sessions),
        visits: stable(visits),
        periods: stable(periods),
        lines: stable(lines),
      };
    };
    const before = await snapshot();
    expect(before.visits.length).toBeGreaterThan(0);
    expect(before.periods.length).toBe(1);
    expect(before.lines.length).toBe(1);

    expect((await lifecycleRequest('suspend', seed.agencyId, 1)).statusCode).toBe(200);
    expect((await lifecycleRequest('activate', seed.agencyId, 2)).statusCode).toBe(200);

    expect(await snapshot()).toEqual(before);
  });

  it('does not expose owner, region, invented, or tenant operational data', async () => {
    const owner = await h.agency('data-isolation');
    const marker = 'private client note that must not leak';
    const client = await h.post(
      '/api/v1/clients',
      {
        name: 'Private Client',
        preferredName: null,
        dateOfBirth: null,
        serviceNotes: marker,
        status: 'active',
      },
      { headers: owner.headers },
    );
    expect(client.statusCode).toBe(201);

    const directory = await get('/api/platform/v1/agencies');
    const id = directory.json().data[0].id as string;
    const details = await get(`/api/platform/v1/agencies/${id}`);

    expect(directory.statusCode).toBe(200);
    expect(details.statusCode).toBe(200);
    expect(JSON.stringify(directory.json())).not.toContain(marker);
    expect(JSON.stringify(details.json())).not.toContain(marker);
    expect(JSON.stringify(details.json())).not.toContain('Private Client');
  });

  it('creates an active agency with default settings and an invited owner role', async () => {
    const response = await createAgencyRequest({
      agencyName: '  Created Agency  ',
      ownerEmail: '  Owner@CreatedAgency.Test ',
      ownerName: '  Initial Owner  ',
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      success: true,
      data: {
        agencyName: 'Created Agency',
        status: 'active',
        ownerInvitationStatus: 'queued',
      },
    });
    expect(Object.keys(response.json().data).sort()).toEqual(
      ['agencyId', 'agencyName', 'ownerInvitationStatus', 'status'].sort(),
    );

    const agencyId = response.json().data.agencyId as string;
    const [agency] = await h.context
      .current()
      .select({
        name: agenciesTable.name,
        status: agenciesTable.status,
        timezone: agenciesTable.timezone,
        timesheetPeriod: agenciesTable.timesheetPeriod,
        timesheetAnchor: agenciesTable.timesheetAnchor,
        offerDeadlineMinutes: agenciesTable.offerDeadlineMinutes,
        visitToleranceMinutes: agenciesTable.visitToleranceMinutes,
        version: agenciesTable.version,
      })
      .from(agenciesTable)
      .where(eq(agenciesTable.id, agencyId));
    expect(agency).toEqual({
      name: 'Created Agency',
      status: 'active',
      timezone: 'America/Vancouver',
      timesheetPeriod: 'biweekly',
      timesheetAnchor: '2026-01-05',
      offerDeadlineMinutes: null,
      visitToleranceMinutes: 15,
      version: 1,
    });

    const [owner] = await h.context
      .current()
      .select({
        id: usersTable.id,
        email: usersTable.email,
        name: usersTable.name,
        status: usersTable.status,
        createdBy: usersTable.createdBy,
      })
      .from(usersTable)
      .where(eq(usersTable.tenantId, agencyId));
    expect(owner).toMatchObject({
      email: 'owner@createdagency.test',
      name: 'Initial Owner',
      status: 'invited',
      createdBy: operatorId,
    });
    const roles = await h.context
      .current()
      .select({ role: userRolesTable.role })
      .from(userRolesTable)
      .where(eq(userRolesTable.userId, owner!.id));
    expect(roles.map(({ role }) => role)).toEqual(['owner']);
  });

  it('queues and sends the owner invitation through the existing outbox flow', async () => {
    const ownerEmail = 'queued-owner@directory.test';
    const response = await createAgencyRequest({
      agencyName: 'Queued Agency',
      ownerEmail,
      ownerName: 'Queued Owner',
    });
    const agencyId = response.json().data.agencyId as string;
    const [owner] = await h.context
      .current()
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.tenantId, agencyId));

    expect(response.statusCode).toBe(201);
    expect(h.mailer.sent).toEqual([]);
    expect(
      await h.count(
        `email_deliveries WHERE user_id = '${owner!.id}' AND kind = 'identity.invitation' AND status = 'pending'`,
      ),
    ).toBe(1);
    expect(
      await h.count("outbox_events WHERE type = 'notifications.delivery.requested'"),
    ).toBe(1);

    await h.worker.drain();

    expect(h.mailer.sent).toHaveLength(1);
    expect(h.mailer.sent[0]?.to).toBe(ownerEmail);
    expect(h.mailer.sent[0]?.text).toContain(`${ORIGIN}/accept-invite#token=`);
    expect(await h.count(`email_deliveries WHERE user_id = '${owner!.id}' AND status = 'sent'`)).toBe(
      1,
    );
  });

  it('accepts the created owner invitation using the existing activation endpoint', async () => {
    const ownerEmail = 'accept-owner@directory.test';
    const response = await createAgencyRequest({
      agencyName: 'Accept Agency',
      ownerEmail,
      ownerName: 'Accept Owner',
    });
    const agencyId = response.json().data.agencyId as string;
    await h.worker.drain();
    const token = h.mailer.tokenFor(ownerEmail);

    const accepted = await h.post('/api/v1/auth/invitations/accept', {
      token,
      name: 'Accept Owner',
      password: PASSWORD,
    });

    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().data.profile.tenantId).toBe(agencyId);
    expect(
      await h.count(
        `users WHERE tenant_id = '${agencyId}' AND email = '${ownerEmail}' AND status = 'active'`,
      ),
    ).toBe(1);
    expect(
      await h.count(
        `user_roles WHERE tenant_id = '${agencyId}' AND user_id IN (SELECT id FROM users WHERE tenant_id = '${agencyId}' AND email = '${ownerEmail}') AND role = 'owner'`,
      ),
    ).toBe(1);
  });

  it('rejects a duplicate owner email without creating a second agency', async () => {
    await h.agency('duplicate-owner');
    const agenciesBefore = await h.count('agencies');
    const usersBefore = await h.count('users');

    const response = await createAgencyRequest({
      agencyName: 'Duplicate Owner Agency',
      ownerEmail: ' OWNER@DUPLICATE-OWNER.TEST ',
      ownerName: 'Second Owner',
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('DUPLICATE');
    expect(await h.count('agencies')).toBe(agenciesBefore);
    expect(await h.count('users')).toBe(usersBefore);
  });

  it('rolls back agency, owner, role, audit, and delivery rows if queuing the email fails', async () => {
    await h.exec(`
      ALTER TABLE outbox_events
      ADD CONSTRAINT reject_invitation_delivery
      CHECK (type <> 'notifications.delivery.requested')
    `);
    const tables = [
      'agencies',
      'users',
      'user_roles',
      'audit_log',
      'email_deliveries',
      'outbox_events',
    ];
    const before = await Promise.all(tables.map((table) => h.count(table)));

    const response = await createAgencyRequest({
      agencyName: 'Rollback Agency',
      ownerEmail: 'rollback@directory.test',
      ownerName: 'Rollback Owner',
    });

    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('INTERNAL');
    expect(await Promise.all(tables.map((table) => h.count(table)))).toEqual(before);
  });

  it('records platform operator, agency, action, and actual request ID in the audit entry', async () => {
    const requestId = randomUUID();
    const response = await createAgencyRequest(
      {
        agencyName: 'Audited Agency',
        ownerEmail: 'audited@directory.test',
        ownerName: 'Audited Owner',
      },
      requestId,
    );
    const agencyId = response.json().data.agencyId as string;
    const entries = await h.context
      .current()
      .select()
      .from(auditLogTable)
      .where(eq(auditLogTable.entityId, agencyId));

    expect(response.json().meta.requestId).toBe(requestId);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      tenantId: agencyId,
      actorId: operatorId,
      action: 'platform.agency.provisioned',
      entityType: 'agency',
      entityId: agencyId,
      requestId,
      details: { ownerInvitationStatus: 'queued' },
    });
  });

  it('keeps invitation secrets out of the API response, audit details, and logs', async () => {
    const ownerEmail = 'safe-owner@directory.test';
    const response = await createAgencyRequest({
      agencyName: 'Safe Agency',
      ownerEmail,
      ownerName: 'Safe Owner',
    });
    const agencyId = response.json().data.agencyId as string;
    await h.worker.drain();
    const token = h.mailer.tokenFor(ownerEmail);
    const entries = await h.context
      .current()
      .select()
      .from(auditLogTable)
      .where(eq(auditLogTable.entityId, agencyId));

    expect(response.body).not.toContain(token);
    expect(response.body).not.toContain(`${ORIGIN}/accept-invite`);
    expect(response.body).not.toContain(PASSWORD);
    expect(JSON.stringify(entries)).not.toContain(token);
    expect(JSON.stringify(entries)).not.toContain(`${ORIGIN}/accept-invite`);
    expect(JSON.stringify(entries)).not.toContain(PASSWORD);
    expect(JSON.stringify(logger.entries)).not.toContain(token);
    expect(JSON.stringify(logger.entries)).not.toContain(`${ORIGIN}/accept-invite`);
    expect(JSON.stringify(logger.entries)).not.toContain(PASSWORD);
  });

  it('rejects caller-supplied identity, permissions, password, and extra fields', async () => {
    const response = await createAgencyRequest({
      agencyName: 'Invalid Agency',
      ownerEmail: 'invalid@directory.test',
      ownerName: 'Invalid Owner',
      tenantId: randomUUID(),
      operatorId: randomUUID(),
      actorId: randomUUID(),
      permissions: ['platform.agencies.read'],
      password: PASSWORD,
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(await h.count('agencies')).toBe(0);
    expect(await h.count('users')).toBe(0);
  });

  it('rejects a restricted OperatorPrincipal without platform.agencies.create', async () => {
    const restricted: OperatorPrincipal = {
      operatorId: randomUUID(),
      permissions: [],
    };
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest('operator', null);
    app.addHook('onRequest', async (request) => {
      request.operator = restricted;
    });
    app.setErrorHandler((error, request, reply) => {
      if (error instanceof DomainError) {
        return reply
          .status(error.statusCode)
          .send(failure(request.id, error.code, error.message));
      }
      return reply.status(500).send(failure(request.id, 'INTERNAL', 'Internal server error'));
    });
    registerAgencyCreationRoutes(app, h.platform.agencyCreation);

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/platform/v1/agencies',
        payload: {
          agencyName: 'Forbidden Agency',
          ownerEmail: 'forbidden@directory.test',
          ownerName: 'Forbidden Owner',
        },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe('FORBIDDEN');
      expect(await h.count('agencies')).toBe(0);
      expect(await h.count('users')).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('does not accept an agency access token for agency creation', async () => {
    const agency = await h.agency('create-audience-check');

    const response = await createAgencyRequest(
      {
        agencyName: 'Token Rejected Agency',
        ownerEmail: 'token-rejected@directory.test',
        ownerName: 'Token Owner',
      },
      randomUUID(),
      agency.headers,
    );

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHENTICATED');
    expect(await h.count('agencies')).toBe(1);
  });

  it('preserves the CLI provisioning return contract and activation-link behavior', async () => {
    const result = await h.identity.provisioning.createAgency({
      agencyName: 'CLI Agency',
      ownerEmail: 'cli-owner@directory.test',
      ownerName: 'CLI Owner',
    });

    expect(Object.keys(result).sort()).toEqual(['activationLink', 'agencyId', 'ownerId'].sort());
    expect(result.activationLink).toContain(`${ORIGIN}/accept-invite#token=`);
    expect(await h.count(`users WHERE id = '${result.ownerId}' AND status = 'invited'`)).toBe(1);
    expect(
      await h.count(`user_roles WHERE user_id = '${result.ownerId}' AND role = 'owner'`),
    ).toBe(1);
    expect(
      await h.count(
        `audit_log WHERE actor_id = '${result.ownerId}' AND entity_type = 'account' AND entity_id = '${result.ownerId}' AND request_id = 'cli' AND action = 'identity.agency.provisioned'`,
      ),
    ).toBe(1);
    expect(await h.count('email_deliveries')).toBe(0);
  });
});
