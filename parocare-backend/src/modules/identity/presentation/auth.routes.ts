import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import { actorFrom, operatorFrom } from '../../../shared/http/actor-from.js';
import { success } from '../../../shared/http/response.js';
import { successSchema } from '../../../shared/http/schemas.js';
import type { AuthService, SignedIn } from '../application/auth-service.js';
import type {
  OperatorSignedIn,
  PlatformAuthService,
} from '../application/platform-auth-service.js';
import { RefreshCookie, type CookiePolicy } from './refresh-cookie.js';
import * as schemas from './schemas.js';

export type AuthRouteOptions = CookiePolicy & {
  /** Attempts per minute per address on routes that accept a password or token. */
  attemptsPerMinute: number;
};

export function registerAuthRoutes(
  app: FastifyInstance,
  auth: AuthService,
  options: AuthRouteOptions,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const cookie = new RefreshCookie('parocare_refresh', '/api/v1/auth', options);
  const open = { public: true };
  const guarded = {
    public: true,
    rateLimit: { max: options.attemptsPerMinute, timeWindow: '1 minute' },
  };
  const signedIn = (reply: FastifyReply, requestId: string, result: SignedIn) => {
    cookie.set(reply, result.refreshToken, result.expiresAt);
    return success(requestId, { accessToken: result.accessToken, profile: result.profile });
  };
  const signedInResponse = { 200: successSchema(schemas.signedInSchema) };
  const emptyResponse = { 200: successSchema(schemas.emptySchema) };

  routes.post(
    '/api/v1/auth/login',
    { config: guarded, schema: { body: schemas.loginBodySchema, response: signedInResponse } },
    async (request, reply) =>
      signedIn(reply, request.id, await auth.login(request.body, request.id)),
  );

  routes.post(
    '/api/v1/auth/refresh',
    { config: open, schema: { response: signedInResponse } },
    async (request, reply) =>
      signedIn(reply, request.id, await auth.refresh(cookie.require(request))),
  );

  routes.post(
    '/api/v1/auth/logout',
    { config: open, schema: { response: emptyResponse } },
    async (request, reply) => {
      const token = cookie.read(request);
      if (token) {
        await auth.logout(token);
      }
      cookie.clear(reply);
      return success(request.id, {}, 'Signed out');
    },
  );

  routes.post(
    '/api/v1/auth/invitations/preview',
    {
      config: guarded,
      schema: {
        body: schemas.tokenBodySchema,
        response: { 200: successSchema(schemas.invitationSchema) },
      },
    },
    async (request) => success(request.id, await auth.invitation(request.body.token)),
  );

  routes.post(
    '/api/v1/auth/invitations/accept',
    { config: guarded, schema: { body: schemas.activateBodySchema, response: signedInResponse } },
    async (request, reply) =>
      signedIn(reply, request.id, await auth.activate(request.body, request.id)),
  );

  routes.post(
    '/api/v1/auth/password/forgot',
    {
      config: guarded,
      schema: { body: schemas.forgotPasswordBodySchema, response: emptyResponse },
    },
    async (request) => {
      await auth.requestPasswordReset(request.body.email);
      return success(request.id, {}, 'If the email has an account, a reset link is on its way');
    },
  );

  routes.post(
    '/api/v1/auth/password/reset',
    { config: guarded, schema: { body: schemas.resetPasswordBodySchema, response: emptyResponse } },
    async (request) => {
      await auth.resetPassword(request.body, request.id);
      return success(request.id, {}, 'Password changed');
    },
  );

  routes.get(
    '/api/v1/me',
    { schema: { response: { 200: successSchema(schemas.profileSchema) } } },
    async (request) => success(request.id, await auth.profile(actorFrom(request).actorId)),
  );
}

export function registerPlatformAuthRoutes(
  app: FastifyInstance,
  auth: PlatformAuthService,
  options: AuthRouteOptions,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const cookie = new RefreshCookie('parocare_admin_refresh', '/api/platform/v1/auth', options);
  const signedIn = (reply: FastifyReply, requestId: string, result: OperatorSignedIn) => {
    cookie.set(reply, result.refreshToken, result.expiresAt);
    return success(requestId, { accessToken: result.accessToken, profile: result.profile });
  };
  const signedInResponse = { 200: successSchema(schemas.operatorSignedInSchema) };

  routes.post(
    '/api/platform/v1/auth/login',
    {
      config: {
        public: true,
        rateLimit: { max: options.attemptsPerMinute, timeWindow: '1 minute' },
      },
      schema: { body: schemas.loginBodySchema, response: signedInResponse },
    },
    async (request, reply) =>
      signedIn(reply, request.id, await auth.login(request.body, request.id)),
  );

  routes.post(
    '/api/platform/v1/auth/refresh',
    { config: { public: true }, schema: { response: signedInResponse } },
    async (request, reply) =>
      signedIn(reply, request.id, await auth.refresh(cookie.require(request))),
  );

  routes.post(
    '/api/platform/v1/auth/logout',
    { config: { public: true }, schema: { response: { 200: successSchema(schemas.emptySchema) } } },
    async (request, reply) => {
      const token = cookie.read(request);
      if (token) {
        await auth.logout(token);
      }
      cookie.clear(reply);
      return success(request.id, {}, 'Signed out');
    },
  );

  routes.get(
    '/api/platform/v1/me',
    { schema: { response: { 200: successSchema(schemas.operatorSchema) } } },
    async (request) => success(request.id, await auth.profile(operatorFrom(request).operatorId)),
  );
}
