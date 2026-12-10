import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { MINUTES_PER_DAY } from '../../../shared/eligibility/dates.js';
import { actorFrom } from '../../../shared/http/actor-from.js';
import { calendarDate, idParams, requiredText, version } from '../../../shared/http/fields.js';
import { success } from '../../../shared/http/response.js';
import { successSchema } from '../../../shared/http/schemas.js';
import { visitBody, visitSchema } from '../../scheduling/presentation/scheduling.routes.js';
import type { CheckedVisit, ReviewService } from '../application/review-service.js';
import { EXCEPTION_CODES, REVIEW_ACTIONS } from '../domain/review.js';

const wall = z.strictObject({
  date: calendarDate,
  minute: z
    .number()
    .int()
    .min(0)
    .max(MINUTES_PER_DAY - 1),
});
const outcome = z.object({
  state: z.enum(['pending', 'clean', 'needsReview', 'reviewed']),
  actualMinutes: z.number().int().nullable(),
  exceptions: z.array(z.object({ code: z.enum(EXCEPTION_CODES), message: z.string() })),
  review: z.object({ action: z.enum(REVIEW_ACTIONS), reason: z.string() }).nullable(),
});
const checked = z.object({ visit: visitSchema, outcome });
const one = <T extends z.ZodType>(schema: T) => ({ 200: successSchema(schema) });

function checkedBody({ visit, outcome: result }: CheckedVisit) {
  return {
    visit: visitBody(visit),
    outcome: {
      ...result,
      review: result.review ? { action: result.review.action, reason: result.review.reason } : null,
    },
  };
}

export function registerVerificationRoutes(app: FastifyInstance, reviews: ReviewService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/verification';
  const params = idParams;
  const detail = checked.extend({
    history: z.array(
      z.object({
        action: z.enum(REVIEW_ACTIONS),
        reason: z.string(),
        by: z.uuid(),
        at: z.string(),
        actualStart: z.string().nullable(),
        actualEnd: z.string().nullable(),
      }),
    ),
  });
  const detailBody = (result: Awaited<ReturnType<ReviewService['detail']>>) => ({
    ...result,
    ...checkedBody(result),
  });

  routes.get(
    `${base}/exceptions`,
    {
      schema: {
        querystring: z.object({ state: z.enum(['open', 'reviewed']).default('open') }),
        response: one(z.array(checked)),
      },
    },
    async (request) => {
      const items = await reviews.queue(actorFrom(request), request.query.state);
      return success(request.id, items.map(checkedBody));
    },
  );

  routes.get(`${base}/visits/:id`, { schema: { params, response: one(detail) } }, async (request) =>
    success(request.id, detailBody(await reviews.detail(actorFrom(request), request.params.id))),
  );

  routes.post(
    `${base}/visits/:id/review`,
    {
      schema: {
        params,
        body: z.discriminatedUnion('action', [
          z.strictObject({
            action: z.enum(['accepted', 'notWorked']),
            reason: requiredText(500),
            version,
          }),
          z.strictObject({
            action: z.literal('corrected'),
            reason: requiredText(500),
            start: wall,
            end: wall,
            version,
          }),
        ]),
        response: one(detail),
      },
    },
    async (request) =>
      success(
        request.id,
        detailBody(await reviews.review(actorFrom(request), request.params.id, request.body)),
        'Decision recorded',
      ),
  );
}
