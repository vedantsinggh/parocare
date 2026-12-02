import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import {
  calendarDate,
  idParams,
  optionalText,
  requiredText,
  saved,
  version,
} from '../../../shared/http/fields.js';
import type { Idempotent } from '../../../shared/http/idempotent.js';
import { paginated, success } from '../../../shared/http/response.js';
import { paginatedSchema, pageQueryShape, successSchema } from '../../../shared/http/schemas.js';
import type { SchedulingService, VisitView } from '../application/scheduling-service.js';
import { SCOPES, VISIT_STATUSES } from '../domain/visit.js';

const minute = z.number().int().min(0).max(2880);
const termsBody = {
  locationId: z.uuid(),
  startMinute: minute,
  endMinute: minute,
  service: optionalText(200),
  instructions: optionalText(5000),
};
const reason = optionalText(500);
const scope = z.enum(SCOPES);

export const visitSchema = z.object({
  ...saved,
  clientId: z.uuid(),
  clientName: z.string(),
  locationId: z.uuid(),
  locationLabel: z.string(),
  address: z.string(),
  seriesId: z.string().nullable(),
  date: z.string(),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
  service: z.string().nullable(),
  instructions: z.string().nullable(),
  status: z.enum(VISIT_STATUSES),
  caregiverId: z.string().nullable(),
  caregiverName: z.string().nullable(),
  assignedAs: z.enum(['employee', 'contractor']).nullable(),
  overrideReason: z.string().nullable(),
  published: z.boolean(),
  escalated: z.boolean(),
  cancelReason: z.string().nullable(),
  problems: z.array(z.object({ code: z.string(), message: z.string() })),
});

export function visitBody(visit: VisitView) {
  return {
    ...visit,
    published: visit.publishedAt !== null,
    escalated: visit.escalatedAt !== null,
  };
}

const bulk = {
  changed: z.number().int(),
  leftOpen: z.array(z.object({ date: z.string(), reason: z.string() })),
};
const summary = z.object({
  weekStart: z.string(),
  ready: z.number().int(),
  open: z.number().int(),
  alreadyPublished: z.number().int(),
  caregivers: z.number().int(),
  unreachable: z.array(z.string()),
  conflicts: z.array(
    z.object({
      visitId: z.uuid(),
      date: z.string(),
      clientName: z.string(),
      message: z.string(),
    }),
  ),
});
const checkResult = z.object({
  outcome: z.enum(['eligible', 'warning', 'blocked']),
  findings: z.array(
    z.object({
      severity: z.enum(['block', 'warning']),
      code: z.string(),
      message: z.string(),
    }),
  ),
  engagement: z.enum(['employee', 'contractor']).nullable(),
  overridable: z.boolean(),
});

const one = <T extends z.ZodType>(schema: T) => ({ 200: successSchema(schema) });
const made = <T extends z.ZodType>(schema: T) => ({ 201: successSchema(schema) });

export function registerSchedulingRoutes(
  app: FastifyInstance,
  scheduling: SchedulingService,
  idempotent: Idempotent,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/schedule';
  const visits = `${base}/visits`;
  const params = idParams;
  const dated = z.object({ date: calendarDate });

  routes.get(
    `${base}/week`,
    {
      schema: {
        querystring: z.object({ date: calendarDate.optional() }),
        response: one(
          z.object({ weekStart: z.string(), today: z.string(), visits: z.array(visitSchema) }),
        ),
      },
    },
    async (request) => {
      const week = await scheduling.week(actorFrom(request), request.query.date ?? null);
      return success(request.id, { ...week, visits: week.visits.map(visitBody) });
    },
  );

  routes.get(
    `${base}/people`,
    {
      schema: {
        response: one(
          z.array(
            z.object({
              id: z.uuid(),
              name: z.string(),
              engagement: z.enum(['employee', 'contractor']).nullable(),
            }),
          ),
        ),
      },
    },
    async (request) => success(request.id, await scheduling.people(actorFrom(request))),
  );

  routes.get(
    '/api/v1/clients/:id/visits',
    {
      schema: {
        params,
        querystring: z.object({ page: pageQueryShape.page, pageSize: pageQueryShape.pageSize }),
        response: { 200: paginatedSchema(visitSchema) },
      },
    },
    async (request) => {
      const result = await scheduling.forClientPage(
        actorFrom(request),
        request.params.id,
        request.query,
      );
      return paginated(request.id, result.items.map(visitBody), {
        ...request.query,
        totalItems: result.totalItems,
      });
    },
  );

  routes.post(
    `${base}/check`,
    {
      schema: {
        body: z.strictObject({
          visitId: z.uuid().nullable(),
          clientId: z.uuid(),
          date: calendarDate,
          startMinute: minute,
          endMinute: minute,
          caregiverId: z.uuid(),
        }),
        response: one(checkResult),
      },
    },
    async (request) =>
      success(request.id, await scheduling.check(actorFrom(request), request.body)),
  );

  routes.post(
    visits,
    {
      schema: {
        body: z.strictObject({
          ...termsBody,
          clientId: z.uuid(),
          date: calendarDate,
          caregiverId: z.uuid().nullable(),
          overrideReason: reason,
        }),
        response: made(visitSchema),
      },
    },
    (request, reply) =>
      idempotent(request, reply, 201, async () =>
        success(request.id, visitBody(await scheduling.create(actorFrom(request), request.body))),
      ),
  );

  routes.post(
    `${base}/series`,
    {
      schema: {
        body: z.strictObject({
          ...termsBody,
          clientId: z.uuid(),
          caregiverId: z.uuid().nullable(),
          weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
          startsOn: calendarDate,
          endsOn: calendarDate.nullable(),
        }),
        response: made(
          z.object({ id: z.uuid(), created: z.number().int(), leftOpen: bulk.leftOpen }),
        ),
      },
    },
    (request, reply) =>
      idempotent(request, reply, 201, async () =>
        success(request.id, await scheduling.createSeries(actorFrom(request), request.body)),
      ),
  );

  routes.get(`${visits}/:id`, { schema: { params, response: one(visitSchema) } }, async (request) =>
    success(request.id, visitBody(await scheduling.get(actorFrom(request), request.params.id))),
  );

  routes.put(
    `${visits}/:id`,
    {
      schema: {
        params,
        body: z.strictObject({
          ...termsBody,
          date: calendarDate,
          caregiverId: z.uuid().nullable(),
          scope,
          overrideReason: reason,
          version,
        }),
        response: one(z.object({ visit: visitSchema, ...bulk })),
      },
    },
    async (request) => {
      const result = await scheduling.update(actorFrom(request), request.params.id, request.body);
      return success(request.id, { ...result, visit: visitBody(result.visit) });
    },
  );

  routes.post(
    `${visits}/:id/cancel`,
    {
      schema: {
        params,
        body: z.strictObject({ reason: requiredText(500), scope, version }),
        response: one(z.object(bulk)),
      },
    },
    async (request) =>
      success(
        request.id,
        await scheduling.cancel(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.get(
    `${base}/publication`,
    { schema: { querystring: dated, response: one(summary) } },
    async (request) =>
      success(request.id, await scheduling.publishSummary(actorFrom(request), request.query.date)),
  );

  routes.post(
    `${base}/publication`,
    {
      schema: { body: z.strictObject({ date: calendarDate }), response: one(summary) },
    },
    async (request) =>
      success(request.id, await scheduling.publish(actorFrom(request), request.body.date)),
  );
}
