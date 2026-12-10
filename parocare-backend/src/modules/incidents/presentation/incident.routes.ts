import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import {
  idParams,
  optionalText,
  requiredText,
  saved,
  version,
} from '../../../shared/http/fields.js';
import { paginated, success } from '../../../shared/http/response.js';
import { paginatedSchema, pageQueryShape, successSchema } from '../../../shared/http/schemas.js';
import type { IncidentService } from '../application/incident-service.js';
import { ENTRY_KINDS, SEVERITIES } from '../domain/incident.js';

const body = {
  summary: requiredText(200),
  description: optionalText(5000),
  severity: z.enum(SEVERITIES),
  ownerId: z.uuid().nullable(),
  clientId: z.uuid().nullable(),
  caregiverId: z.uuid().nullable(),
  visitId: z.uuid().nullable(),
};
const status = z.enum(['open', 'resolved']);
const incident = z.object({
  ...saved,
  number: z.number().int(),
  summary: z.string(),
  description: z.string().nullable(),
  severity: z.enum(SEVERITIES),
  status,
  ownerId: z.string().nullable(),
  ownerName: z.string().nullable(),
  clientId: z.string().nullable(),
  clientName: z.string().nullable(),
  caregiverId: z.string().nullable(),
  caregiverName: z.string().nullable(),
  visitId: z.string().nullable(),
  resolution: z.string().nullable(),
  reportedAt: z.string(),
});
const detail = incident.extend({
  timeline: z.array(
    z.object({ kind: z.enum(ENTRY_KINDS), body: z.string(), by: z.string(), at: z.string() }),
  ),
});
const one = { 200: successSchema(detail) };

export function registerIncidentRoutes(app: FastifyInstance, incidents: IncidentService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/incidents';
  const byId = `${base}/:id`;
  const params = idParams;

  routes.get(
    base,
    {
      schema: {
        querystring: z.object({
          page: pageQueryShape.page,
          pageSize: pageQueryShape.pageSize,
          status: status.optional(),
        }),
        response: { 200: paginatedSchema(incident) },
      },
    },
    async (request) => {
      const { page, pageSize, status: filter } = request.query;
      const result = await incidents.list(actorFrom(request), {
        page,
        pageSize,
        ...(filter ? { status: filter } : {}),
      });
      return paginated(request.id, result.items, { page, pageSize, totalItems: result.totalItems });
    },
  );

  routes.post(
    base,
    { schema: { body: z.strictObject(body), response: { 201: successSchema(detail) } } },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await incidents.create(actorFrom(request), request.body),
        'Incident recorded',
      );
    },
  );

  routes.get(byId, { schema: { params, response: one } }, async (request) =>
    success(request.id, await incidents.get(actorFrom(request), request.params.id)),
  );

  routes.patch(
    byId,
    { schema: { params, body: z.strictObject({ ...body, version }), response: one } },
    async (request) =>
      success(
        request.id,
        await incidents.update(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.post(
    `${byId}/entries`,
    {
      schema: {
        params,
        body: z.strictObject({ kind: z.enum(['note', 'action']), body: requiredText(5000) }),
        response: one,
      },
    },
    async (request) =>
      success(
        request.id,
        await incidents.addEntry(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.post(
    `${byId}/resolve`,
    {
      schema: {
        params,
        body: z.strictObject({ resolution: requiredText(5000), version }),
        response: one,
      },
    },
    async (request) =>
      success(
        request.id,
        await incidents.resolve(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.post(
    `${byId}/reopen`,
    {
      schema: {
        params,
        body: z.strictObject({ reason: requiredText(500), version }),
        response: one,
      },
    },
    async (request) =>
      success(
        request.id,
        await incidents.reopen(actorFrom(request), request.params.id, request.body),
      ),
  );
}
