import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import { calendarDate, idParams, optionalText, requiredText } from '../../../shared/http/fields.js';
import { success } from '../../../shared/http/response.js';
import { successSchema } from '../../../shared/http/schemas.js';
import type { CaregiverService } from '../../caregivers/application/caregiver-service.js';
import { TIME_OFF_STATUSES } from '../../caregivers/domain/caregiver.js';
import type { CoverageService } from '../../coverage/application/coverage-service.js';
import { OFFER_STATUSES } from '../../coverage/domain/coverage.js';
import { VISIT_STATUSES } from '../../scheduling/domain/visit.js';
import type { VisitWorkService } from '../application/visit-work-service.js';

const brief = {
  id: z.uuid(),
  date: z.string(),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
  status: z.enum(VISIT_STATUSES),
  service: z.string().nullable(),
  clientName: z.string(),
  address: z.string(),
};
const clock = z.array(z.object({ type: z.enum(['in', 'out']), at: z.string() }));
const notes = z.array(z.object({ id: z.uuid(), body: z.string(), at: z.string() }));
const detail = z.object({
  ...brief,
  instructions: z.string().nullable(),
  accessNotes: z.string().nullable(),
  clock,
  notes,
  canClockIn: z.boolean(),
  canClockOut: z.boolean(),
});
const ownOffer = z.object({
  id: z.uuid(),
  status: z.enum(OFFER_STATUSES),
  date: z.string(),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
  service: z.string().nullable(),
  city: z.string(),
  message: z.string().nullable(),
  deadlineText: z.string(),
});
const timeOff = z.object({
  id: z.uuid(),
  startsOn: z.string(),
  endsOn: z.string(),
  reason: z.string().nullable(),
  status: z.enum(TIME_OFF_STATUSES),
  decisionReason: z.string().nullable(),
});
const one = <T extends z.ZodType>(schema: T) => ({ 200: successSchema(schema) });

/** Routes about the signed-in caregiver. None takes a caregiver id. */
export function registerMeRoutes(
  app: FastifyInstance,
  work: VisitWorkService,
  coverage: CoverageService,
  caregivers: CaregiverService,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/me';
  const params = idParams;

  routes.get(
    `${base}/schedule`,
    {
      schema: {
        querystring: z.object({ from: calendarDate.optional() }),
        response: one(
          z.object({
            name: z.string(),
            today: z.string(),
            from: z.string(),
            visits: z.array(z.object(brief)),
          }),
        ),
      },
    },
    async (request) =>
      success(request.id, await work.schedule(actorFrom(request), request.query.from ?? null)),
  );

  routes.get(`${base}/visits/:id`, { schema: { params, response: one(detail) } }, async (request) =>
    success(request.id, await work.visit(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${base}/visits/:id/clock-in`,
    { schema: { params, response: one(detail) } },
    async (request) =>
      success(request.id, await work.clockIn(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${base}/visits/:id/clock-out`,
    { schema: { params, response: one(detail) } },
    async (request) =>
      success(request.id, await work.clockOut(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${base}/visits/:id/notes`,
    {
      schema: { params, body: z.strictObject({ body: requiredText(5000) }), response: one(detail) },
    },
    async (request) =>
      success(
        request.id,
        await work.addNote(actorFrom(request), request.params.id, request.body.body),
      ),
  );

  routes.get(
    `${base}/offers`,
    { schema: { response: one(z.array(ownOffer)) } },
    async (request) => {
      const actor = actorFrom(request);
      const me = await work.self(actor);
      return success(request.id, await coverage.ownOffers(actor, me.id));
    },
  );

  for (const [action, answer] of [
    ['accept', 'accepted'],
    ['decline', 'declined'],
  ] as const) {
    routes.post(
      `${base}/offers/:id/${action}`,
      {
        schema: { params, response: one(z.object({ status: z.enum(OFFER_STATUSES) })) },
      },
      async (request) => {
        const actor = actorFrom(request);
        const me = await work.self(actor);
        const status = await coverage.respond(actor, me.id, request.params.id, answer);
        return success(request.id, { status });
      },
    );
  }

  routes.get(
    `${base}/time-off`,
    { schema: { response: one(z.array(timeOff)) } },
    async (request) => {
      const actor = actorFrom(request);
      const me = await work.self(actor);
      return success(request.id, await caregivers.ownTimeOff(actor, me.id));
    },
  );

  routes.post(
    `${base}/time-off`,
    {
      schema: {
        body: z.strictObject({
          startsOn: calendarDate,
          endsOn: calendarDate,
          reason: optionalText(500),
        }),
        response: { 201: successSchema(timeOff) },
      },
    },
    async (request, reply) => {
      const actor = actorFrom(request);
      const me = await work.self(actor);
      reply.code(201);
      return success(request.id, await caregivers.requestOwnTimeOff(actor, me.id, request.body));
    },
  );

  routes.get(
    '/api/v1/schedule/visits/:id/evidence',
    {
      schema: {
        params,
        response: one(
          z.object({
            clock: z.array(
              z.object({
                type: z.enum(['in', 'out']),
                at: z.string(),
                scheduledDate: z.string(),
                scheduledStartMinute: z.number().int(),
                scheduledEndMinute: z.number().int(),
              }),
            ),
            actualMinutes: z.number().int().nullable(),
            notes,
          }),
        ),
      },
    },
    async (request) =>
      success(request.id, await work.evidence(actorFrom(request), request.params.id)),
  );
}
