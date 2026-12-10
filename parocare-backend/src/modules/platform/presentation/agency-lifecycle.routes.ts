import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import { operatorFrom } from '../../../shared/http/actor-from.js';
import { success } from '../../../shared/http/response.js';
import type { PlatformAgencyLifecycleService } from '../application/agency-lifecycle-service.js';
import {
  agencyLifecycleBodySchema,
  agencyLifecycleParamsSchema,
  agencyLifecycleResponseSchema,
} from './agency-lifecycle.schemas.js';

export function registerAgencyLifecycleRoutes(
  app: FastifyInstance,
  lifecycle: PlatformAgencyLifecycleService,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const routeSchema = {
    params: agencyLifecycleParamsSchema,
    body: agencyLifecycleBodySchema,
    response: { 200: agencyLifecycleResponseSchema },
  };

  routes.post(
    '/api/platform/v1/agencies/:id/suspend',
    { schema: routeSchema },
    async (request) =>
      success(
        request.id,
        await lifecycle.suspend(
          operatorFrom(request),
          request.id,
          request.params.id,
          request.body.expectedVersion,
        ),
        'Agency suspended',
      ),
  );

  routes.post(
    '/api/platform/v1/agencies/:id/activate',
    { schema: routeSchema },
    async (request) =>
      success(
        request.id,
        await lifecycle.activate(
          operatorFrom(request),
          request.id,
          request.params.id,
          request.body.expectedVersion,
        ),
        'Agency activated',
      ),
  );
}
