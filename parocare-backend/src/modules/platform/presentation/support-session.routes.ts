import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { operatorFrom } from '../../../shared/http/actor-from.js';
import { paginated, success } from '../../../shared/http/response.js';
import type { SupportSessionService } from '../application/support-session-service.js';
import { supportSessionAgencyParamsSchema, supportSessionListResponseSchema, supportSessionParamsSchema, supportSessionQuerySchema, supportSessionSingleResponseSchema, supportSessionStartBodySchema } from './support-session.schemas.js';

export function registerSupportSessionRoutes(app: FastifyInstance, service: SupportSessionService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  routes.post('/api/platform/v1/agencies/:id/support-sessions', { schema: { params: supportSessionAgencyParamsSchema, body: supportSessionStartBodySchema, response: { 201: supportSessionSingleResponseSchema } } }, async (request, reply) => {
    const data = await service.start(operatorFrom(request), request.id, request.params.id, request.body.justification);
    return reply.code(201).send(success(request.id, data, 'Support session started'));
  });
  routes.get('/api/platform/v1/support-sessions', { schema: { querystring: supportSessionQuerySchema, response: { 200: supportSessionListResponseSchema } } }, async (request) => {
    const { page, limit, agencyId, status } = request.query;
    const result = await service.list(operatorFrom(request), {
      page,
      limit,
      ...(agencyId ? { agencyId } : {}),
      ...(status ? { status } : {}),
    });
    return paginated(request.id, result.items, { page, pageSize: limit, totalItems: result.totalItems }, 'Support sessions');
  });
  routes.get('/api/platform/v1/support-sessions/:id', { schema: { params: supportSessionParamsSchema, response: { 200: supportSessionSingleResponseSchema } } }, async (request) => success(request.id, await service.get(operatorFrom(request), request.params.id), 'Support session'));
  routes.post('/api/platform/v1/support-sessions/:id/end', { schema: { params: supportSessionParamsSchema, response: { 200: supportSessionSingleResponseSchema } } }, async (request) => success(request.id, await service.end(operatorFrom(request), request.id, request.params.id), 'Support session ended'));
}
