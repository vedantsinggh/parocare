import { buildApp, type AppDependencies } from './app.js';

/** Routes never run while the document is generated, so their collaborators are empty. */
export async function renderOpenApiDocument(): Promise<string> {
  const app = await buildApp({
    nodeEnv: 'test',
    logLevel: 'fatal',
    corsOrigins: [],
    rateLimitMax: 1,
    trustProxy: false,
    authAttemptsPerMinute: 1,
    identity: {} as AppDependencies['identity'],
    platform: {} as AppDependencies['platform'],
    agency: {} as AppDependencies['agency'],
    notifications: {} as AppDependencies['notifications'],
    operations: {
      clients: {},
      caregivers: {},
      scheduling: {},
      coverage: {},
      verification: { reviews: {}, work: {} },
      timesheets: {},
      billing: {},
      incidents: {},
      reporting: { reporting: {} },
    } as AppDependencies['operations'],
    idempotent: (_request, _reply, _statusCode, work) => work(),
    checkDatabase: () => Promise.resolve(false),
  });
  await app.ready();
  const document = app.swagger();
  await app.close();
  return `${JSON.stringify(document, null, 2)}\n`;
}
