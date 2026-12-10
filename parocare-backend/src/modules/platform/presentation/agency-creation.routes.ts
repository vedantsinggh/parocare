import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import { operatorFrom } from '../../../shared/http/actor-from.js';
import { success } from '../../../shared/http/response.js';
import type { PlatformAgencyCreationService } from '../application/agency-creation-service.js';
import {
  agencyCreationBodySchema,
  agencyCreationResponseSchema,
} from './agency-creation.schemas.js';

export function registerAgencyCreationRoutes(
  app: FastifyInstance,
  creation: PlatformAgencyCreationService,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.post(
    '/api/platform/v1/agencies',
    {
      schema: {
        body: agencyCreationBodySchema,
        response: { 201: agencyCreationResponseSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          success(
            request.id,
            await creation.create(operatorFrom(request), request.id, request.body),
            'Agency created; owner invitation queued',
          ),
        ),
  );
}
