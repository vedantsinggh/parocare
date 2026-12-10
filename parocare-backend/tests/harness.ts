import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import type { FastifyInstance, InjectOptions } from 'fastify';
import postgres from 'postgres';

import { buildApp, type AppDependencies } from '../src/app.js';
import { DrizzleAuditLog } from '../src/database/drizzle-audit-log.js';
import { DrizzleIdempotencyStore } from '../src/database/drizzle-idempotency-store.js';
import { DrizzleOutbox } from '../src/database/drizzle-outbox.js';
import { listMigrationFiles, migrationsDirectory } from '../src/database/migrate.js';
import { schema, type AppDatabase } from '../src/database/schema.js';
import { DatabaseContext } from '../src/database/transaction.js';
import { createOperations } from '../src/modules/operations.js';
import { createAgencyModule } from '../src/modules/agency/agency.module.js';
import {
  createIdentityModule,
  type IdentityModule,
} from '../src/modules/identity/identity.module.js';
import { createNotificationsModule } from '../src/modules/notifications/notifications.module.js';
import { createPlatformModule } from '../src/modules/platform/platform.module.js';
import { JwtAccessTokens } from '../src/shared/auth/jwt-token.js';
import { createIdempotent } from '../src/shared/http/idempotent.js';
import { IdempotencyService } from '../src/shared/idempotency/idempotency.js';
import { SystemIdGenerator } from '../src/shared/ids/id-generator.js';
import { OutboxWorker } from '../src/shared/outbox/outbox-worker.js';
import type { Logger } from '../src/shared/logging/logger.js';
import { CapturingMailer, FakeClock, FakeHasher, NoopLogger } from './fakes.js';

type Database = {
  db: AppDatabase;
  exec(script: string): Promise<void>;
  close(): Promise<void>;
};

async function pglite(): Promise<Database> {
  const client = new PGlite({ extensions: { btree_gist } });
  return {
    db: drizzlePglite(client, { schema }) as unknown as AppDatabase,
    exec: async (script) => void (await client.exec(script)),
    close: () => client.close(),
  };
}

/** A throwaway schema on a real server, which also exercises concurrent transactions. */
async function server(url: string): Promise<Database> {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const client = postgres(url, {
    max: 5,
    connection: { search_path: name },
    onnotice: () => undefined,
  });
  await client.unsafe(`CREATE SCHEMA ${name}`);
  // Test files start together, and creating an extension is not safe to race.
  await client.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4242)`;
    await tx.unsafe('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
  });
  return {
    db: drizzlePostgres(client, { schema }),
    exec: async (script) => void (await client.unsafe(script)),
    close: async () => {
      await client.unsafe(`DROP SCHEMA ${name} CASCADE`);
      await client.end({ timeout: 5 });
    },
  };
}

const serverUrl = process.env.TEST_DATABASE_URL;

export const engines = [
  { engine: 'PGlite', open: pglite, concurrent: false },
  ...(serverUrl ? [{ engine: 'PostgreSQL', open: () => server(serverUrl), concurrent: true }] : []),
];

export const PASSWORD = 'correct-horse-battery';
export const ORIGIN = 'http://app.test';
const SECRET = 'test-secret-test-secret-test-secret';

export type SignedIn = {
  token: string;
  cookie: string;
  id: string;
  tenantId: string;
  headers: { authorization: string };
};

/** The whole API over a real database, with only the clock, hashing and mail replaced. */
export async function createHarness(
  open: () => Promise<Database> = pglite,
  overrides: Partial<AppDependencies> = {},
  logger: Logger = new NoopLogger(),
) {
  const database = await open();
  for (const file of await listMigrationFiles(migrationsDirectory())) {
    await database.exec(readFileSync(file.path, 'utf8'));
  }
  const context = new DatabaseContext(database.db);
  const ids = new SystemIdGenerator();
  const clock = new FakeClock(new Date('2026-01-31T14:30:00.000Z'));
  const mailer = new CapturingMailer();
  const outbox = new DrizzleOutbox(context, ids);
  const accessTokens = new JwtAccessTokens(SECRET, '15m');
  const audit = new DrizzleAuditLog(context, ids);
  const agency = createAgencyModule({ database: context, clock, audit });
  const notifications = createNotificationsModule({
    database: context,
    outbox,
    mailer,
    replyTo: agency.replyTo,
    webAppUrl: ORIGIN,
    directory: () => identity.directory,
    clock,
    ids,
    logger,
    audit,
  });
  const operations = createOperations({
    database: context,
    clock,
    ids,
    audit,
    outbox,
    notifier: notifications.dispatcher,
    agency,
    identity: () => identity,
  });
  const identity: IdentityModule = createIdentityModule({
    database: context,
    passwords: new FakeHasher(),
    accessTokens,
    mail: notifications.dispatcher,
    notifier: notifications.dispatcher,
    clock,
    ids,
    logger,
    audit,
    webAppUrl: ORIGIN,
  });
  const platform = createPlatformModule({
    database: context,
    provisioning: identity.provisioning,
    audit,
    clock,
    ids,
  });
  for (const [kind, composer] of identity.emailComposers) {
    notifications.sender.register(kind, composer);
  }
  const worker = new OutboxWorker(
    outbox,
    new Map([...notifications.outboxHandlers, ...operations.outboxHandlers]),
    context,
    clock,
    logger,
  );
  const app: FastifyInstance = await buildApp({
    nodeEnv: 'test',
    logLevel: 'info',
    corsOrigins: [ORIGIN],
    rateLimitMax: 10_000,
    authAttemptsPerMinute: 10_000,
    trustProxy: false,
    identity,
    platform,
    agency,
    notifications,
    operations,
    idempotent: createIdempotent(
      new IdempotencyService(new DrizzleIdempotencyStore(context), context, clock),
      SECRET,
    ),
    checkDatabase: async () => true,
    ...overrides,
  });

  const signedIn = (response: Awaited<ReturnType<FastifyInstance['inject']>>): SignedIn => {
    if (response.statusCode !== 200) {
      throw new Error(`Sign in failed: ${response.body}`);
    }
    const { accessToken, profile } = response.json().data;
    return {
      token: accessToken,
      cookie: response.cookies[0]?.value ?? '',
      id: profile.id,
      tenantId: profile.tenantId,
      headers: { authorization: `Bearer ${accessToken}` },
    };
  };

  const post = (url: string, payload?: object, extra: Partial<InjectOptions> = {}) =>
    app.inject({ method: 'POST', url, ...(payload ? { payload } : {}), ...extra });

  const login = async (email: string, password = PASSWORD) =>
    signedIn(await post('/api/v1/auth/login', { email, password }));

  return {
    app,
    clock,
    context,
    identity,
    platform,
    logger,
    notifications,
    operations,
    mailer,
    outbox,
    worker,
    accessTokens,
    exec: database.exec,
    post,
    login,
    signedIn,
    async count(table: string): Promise<number> {
      const result: unknown = await context
        .current()
        .execute(sql.raw(`select count(*)::int as total from ${table}`));
      const rows = Array.isArray(result) ? result : (result as { rows: unknown[] }).rows;
      return (rows[0] as { total: number }).total;
    },
    /** A new agency with a signed-in owner. */
    async agency(label: string): Promise<SignedIn> {
      const email = `owner@${label}.test`;
      await identity.provisioning.createAgency({
        agencyName: label,
        ownerEmail: email,
        ownerName: 'Alex Owner',
        password: PASSWORD,
      });
      return login(email);
    },
    invite(actor: SignedIn, email: string, roles: string[], extra: object = {}, headers = {}) {
      return post(
        '/api/v1/identity/accounts',
        { email, name: 'Jordan Lee', roles, ...extra },
        { headers: { ...actor.headers, ...headers } },
      );
    },
    /** Invites, delivers the mail, activates and returns the new session. */
    async join(actor: SignedIn, email: string, roles: string[]): Promise<SignedIn> {
      const invited = await this.invite(actor, email, roles);
      if (invited.statusCode !== 201) {
        throw new Error(`Invite failed: ${invited.body}`);
      }
      await worker.drain();
      return signedIn(
        await post('/api/v1/auth/invitations/accept', {
          token: mailer.tokenFor(email),
          name: 'Jordan Lee',
          password: PASSWORD,
        }),
      );
    },
    async close(): Promise<void> {
      await app.close();
      await database.close();
    },
  };
}

export type Harness = Awaited<ReturnType<typeof createHarness>>;
