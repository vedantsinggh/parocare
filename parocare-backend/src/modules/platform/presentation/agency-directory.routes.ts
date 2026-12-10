import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import { operatorFrom } from '../../../shared/http/actor-from.js';
import { paginated, success } from '../../../shared/http/response.js';
import {
  agencyDirectoryDetailsResponseSchema,
  agencyDirectoryIdParamsSchema,
  agencyDirectoryQuerySchema,
  agencyDirectoryResponseSchema,
} from './agency-directory.schemas.js';
import type { AgencyDirectoryService } from '../application/agency-directory-service.js';

export function registerAgencyDirectoryRoutes(
  app: FastifyInstance,
  directory: AgencyDirectoryService,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    '/api/platform/v1/agencies',
    {
      schema: {
        querystring: agencyDirectoryQuerySchema,
        response: { 200: agencyDirectoryResponseSchema },
      },
    },
    async (request) => {
      const result = await directory.list(operatorFrom(request), request.query);
      return paginated(
        request.id,
        result.items,
        {
          page: request.query.page,
          pageSize: request.query.limit,
          totalItems: result.totalItems,
        },
        'Agencies',
      );
    },
  );

  routes.get(
    '/api/platform/v1/agencies/:id',
    {
      schema: {
        params: agencyDirectoryIdParamsSchema,
        response: { 200: agencyDirectoryDetailsResponseSchema },
      },
    },
    async (request) =>
      success(request.id, await directory.get(operatorFrom(request), request.params.id), 'Agency'),
  );
}
