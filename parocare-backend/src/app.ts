import { randomUUID } from 'node:crypto';

import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { MAX_BODY_BYTES, REDACT_PATHS, REQUEST_ID_PATTERN } from './config/constants.js';
import type { Env } from './config/env.js';
import {
  AuthenticationError,
  DomainError,
  ForbiddenActionError,
} from './shared/errors/domain-error.js';
import type { OperatorPrincipal, Principal } from './shared/http/actor.js';
import type { Idempotent } from './shared/http/idempotent.js';
import { failure } from './shared/http/response.js';
import { registerHealthRoutes } from './modules/health/health.routes.js';
import type { AgencyModule } from './modules/agency/agency.module.js';
import { registerSettingsRoutes } from './modules/agency/presentation/settings.routes.js';
import type { NotificationsModule } from './modules/notifications/notifications.module.js';
import { registerNotificationRoutes } from './modules/notifications/presentation/notification.routes.js';
import type { Operations } from './modules/operations.js';
import { registerSchedulingRoutes } from './modules/scheduling/presentation/scheduling.routes.js';
import { registerCoverageRoutes } from './modules/coverage/presentation/coverage.routes.js';
import { registerBillingRoutes } from './modules/billing/presentation/billing.routes.js';
import { registerIncidentRoutes } from './modules/incidents/presentation/incident.routes.js';
import { registerTimesheetRoutes } from './modules/timesheets/presentation/timesheet.routes.js';
import { registerVerificationRoutes } from './modules/verification/presentation/verification.routes.js';
import { registerMeRoutes } from './modules/verification/presentation/me.routes.js';
import { registerCaregiverRoutes } from './modules/caregivers/presentation/caregiver.routes.js';
import { registerClientRoutes } from './modules/clients/presentation/client.routes.js';
import type { IdentityModule } from './modules/identity/identity.module.js';
import { registerAccountRoutes } from './modules/identity/presentation/account.routes.js';
import {
  registerAuthRoutes,
  registerPlatformAuthRoutes,
} from './modules/identity/presentation/auth.routes.js';
import { registerReportingRoutes } from './modules/reporting/presentation/reporting.routes.js';
import type { PlatformModule } from './modules/platform/platform.module.js';
import { registerAgencyDirectoryRoutes } from './modules/platform/presentation/agency-directory.routes.js';
import { registerSupportSessionRoutes } from './modules/platform/presentation/support-session.routes.js';
import { registerAgencyCreationRoutes } from './modules/platform/presentation/agency-creation.routes.js';
import { registerAgencyLifecycleRoutes } from './modules/platform/presentation/agency-lifecycle.routes.js';
import { AGENCY_PERMISSIONS, Permission } from './shared/auth/permissions.js';

declare module 'fastify' {
  interface FastifyRequest {
    actor: Principal | null;
    operator: OperatorPrincipal | null;
  }
  interface FastifyContextConfig {
    /** Reachable without an access token. */
    public?: boolean;
  }
}

const PLATFORM_PREFIX = '/api/platform/';
const SUPPORT_SESSION_HEADER = 'x-support-session-id';
const SUPPORT_READ_PERMISSIONS = AGENCY_PERMISSIONS.filter((permission) =>
  permission.endsWith('.read'),
).concat(
  // CSV export is a GET that computes a response without changing agency state.
  Permission.reporting.exports.create,
);

function rejectSupportMutation(method: string): void {
  if (method !== 'GET' && method !== 'HEAD') {
    throw new ForbiddenActionError(
      'SUPPORT_ACCESS_READ_ONLY',
      'Support access is read-only',
    );
  }
}

export type AppDependencies = {
  nodeEnv: Env['NODE_ENV'];
  logLevel: Env['LOG_LEVEL'];
  corsOrigins: readonly string[];
  rateLimitMax: number;
  trustProxy: boolean;
  authAttemptsPerMinute: number;
  identity: Pick<IdentityModule, 'auth' | 'platformAuth' | 'accounts'>;
  platform: Pick<PlatformModule, 'agencyDirectory' | 'agencyCreation' | 'agencyLifecycle' | 'supportSessions'>;
  agency: Pick<AgencyModule, 'settings'>;
  notifications: Pick<NotificationsModule, 'inbox'>;
  operations: Omit<Operations, 'outboxHandlers' | 'reporting'> & {
    reporting?: Operations['reporting'];
  };
  idempotent: Idempotent;
  checkDatabase: () => Promise<boolean>;
};

function validationMessage(error: { validation: ReadonlyArray<{ message?: string }> }): string {
  const details = error.validation
    .map((issue) => issue.message)
    .filter((message): message is string => typeof message === 'string' && message.length > 0);
  return details.length > 0 ? details.join('; ') : 'Request validation failed';
}

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: MAX_BODY_BYTES,
    trustProxy: deps.trustProxy,
    logger:
      deps.nodeEnv === 'test'
        ? false
        : {
            level: deps.logLevel,
            redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
          },
    genReqId: (request) => {
      const header = request.headers['x-request-id'];
      if (typeof header === 'string' && REQUEST_ID_PATTERN.test(header)) {
        return header;
      }
      return randomUUID();
    },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('actor', null);
  app.decorateRequest('operator', null);

  await app.register(cors, {
    origin: deps.corsOrigins.length > 0 ? [...deps.corsOrigins] : false,
    // The refresh cookie travels with cross-origin requests from the apps.
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(helmet);
  await app.register(cookie);
  await app.register(rateLimit, {
    max: deps.rateLimitMax,
    timeWindow: '1 minute',
  });

  // Registered before the routes so it sees them. The document is exported, not served.
  await app.register(swagger, {
    openapi: {
      info: { title: 'Parocare API', version: '0.1.0' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
      security: [{ bearer: [] }],
    },
    transform: jsonSchemaTransform,
  });

  app.setErrorHandler((error, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply
        .status(422)
        .send(failure(request.id, 'VALIDATION_ERROR', validationMessage(error)));
    }
    if (isResponseSerializationError(error)) {
      request.log.error({ err: error }, 'response serialization failed');
      return reply.status(500).send(failure(request.id, 'INTERNAL', 'Internal server error'));
    }
    if (error instanceof DomainError) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error, code: error.code }, error.message);
      } else {
        request.log.info({ code: error.code }, error.message);
      }
      return reply.status(error.statusCode).send(failure(request.id, error.code, error.message));
    }
    const statusCode =
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof error.statusCode === 'number'
        ? error.statusCode
        : 500;
    if (statusCode >= 400 && statusCode < 500) {
      const code = statusCode === 429 ? 'RATE_LIMITED' : 'REQUEST_REJECTED';
      const message = statusCode === 429 ? 'Too many requests' : 'Request could not be processed';
      return reply.status(statusCode).send(failure(request.id, code, message));
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send(failure(request.id, 'INTERNAL', 'Internal server error'));
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send(failure(request.id, 'NOT_FOUND', 'Route not found'));
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    if (request.method === 'OPTIONS') {
      return;
    }
    const supportSessionHeader = request.headers[SUPPORT_SESSION_HEADER];
    if (request.routeOptions.config.public && supportSessionHeader === undefined) {
      return;
    }
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      throw new AuthenticationError('Invalid or missing credentials');
    }
    const token = header.slice('Bearer '.length).trim();
    if (token.length === 0) {
      throw new AuthenticationError('Invalid or missing credentials');
    }
    if (supportSessionHeader !== undefined && typeof supportSessionHeader !== 'string') {
      throw new AuthenticationError('Invalid or expired support access');
    }
    const supportSessionId =
      typeof supportSessionHeader === 'string' ? supportSessionHeader : undefined;

    // Platform endpoints keep their normal identity. Supplying a support session also
    // binds this request to that active session and applies the same mutation guard.
    if (request.routeOptions.url?.startsWith(PLATFORM_PREFIX)) {
      const operator = await deps.identity.platformAuth.authenticate(token);
      request.operator = operator;
      if (supportSessionId !== undefined) {
        await deps.platform.supportSessions.resolveAccess(operator, supportSessionId);
        rejectSupportMutation(request.method);
        throw new ForbiddenActionError(
          'SUPPORT_ACCESS_SCOPE',
          'Support access is limited to agency routes',
        );
      }
      return;
    }

    if (supportSessionId !== undefined) {
      const operator = await deps.identity.platformAuth.authenticate(token);
      const { tenantId } = await deps.platform.supportSessions.resolveAccess(
        operator,
        supportSessionId,
      );
      rejectSupportMutation(request.method);
      request.actor = {
        actorId: operator.operatorId,
        tenantId,
        roles: [],
        permissions: SUPPORT_READ_PERMISSIONS,
      };
      return;
    }

    // Agency authentication and authorization remain unchanged when support context is absent.
    request.actor = await deps.identity.auth.authenticate(token);
  });

  registerHealthRoutes(app, deps.checkDatabase);
  const authOptions = {
    secure: deps.nodeEnv === 'production',
    allowedOrigins: deps.corsOrigins,
    attemptsPerMinute: deps.authAttemptsPerMinute,
  };
  registerAuthRoutes(app, deps.identity.auth, authOptions);
  registerPlatformAuthRoutes(app, deps.identity.platformAuth, authOptions);
  registerAgencyDirectoryRoutes(app, deps.platform.agencyDirectory);
  registerSupportSessionRoutes(app, deps.platform.supportSessions);
  registerAgencyCreationRoutes(app, deps.platform.agencyCreation);
  registerAgencyLifecycleRoutes(app, deps.platform.agencyLifecycle);
  registerAccountRoutes(app, deps.identity.accounts, deps.idempotent);
  registerSettingsRoutes(app, deps.agency.settings);
  registerNotificationRoutes(app, deps.notifications.inbox);
  const {
    clients,
    caregivers,
    scheduling,
    coverage,
    verification,
    timesheets,
    billing,
    incidents,
    reporting,
  } = deps.operations;
  if (reporting) registerReportingRoutes(app, reporting.reporting);
  registerTimesheetRoutes(app, timesheets.timesheets);
  registerBillingRoutes(app, billing.billing);
  registerIncidentRoutes(app, incidents.incidents);
  registerClientRoutes(app, clients.clients);
  registerCaregiverRoutes(app, caregivers.caregivers);
  registerSchedulingRoutes(app, scheduling.scheduling, deps.idempotent);
  registerCoverageRoutes(app, coverage.coverage, deps.idempotent);
  registerVerificationRoutes(app, verification.reviews);
  registerMeRoutes(app, verification.work, coverage.coverage, caregivers.caregivers);
  return app;
}
