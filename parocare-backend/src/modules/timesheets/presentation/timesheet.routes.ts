import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import { calendarDate, version } from '../../../shared/http/fields.js';
import { success } from '../../../shared/http/response.js';
import { successSchema } from '../../../shared/http/schemas.js';
import type { TimesheetService } from '../application/timesheet-service.js';

const status = z.enum(['open', 'submitted', 'approved']);
const span = { startsOn: calendarDate, endsOn: calendarDate };
const period = z.object({
  startsOn: z.string(),
  endsOn: z.string(),
  id: z.string().nullable(),
  status,
  version: z.number().int(),
  caregivers: z.number().int(),
  actualMinutes: z.number().int(),
  needsReview: z.number().int(),
  pending: z.number().int(),
});
const row = z.object({
  caregiverId: z.uuid(),
  name: z.string(),
  engagement: z.enum(['employee', 'contractor']).nullable(),
  visits: z.number().int(),
  scheduledMinutes: z.number().int(),
  actualMinutes: z.number().int(),
  needsReview: z.number().int(),
  pending: z.number().int(),
  employeePayableMinutes: z.number().int(),
  contractorPayableMinutes: z.number().int(),
  payRateCents: z.number().int().nullable(),
  payCents: z.number().int().nullable(),
});
const detail = z.object({
  startsOn: z.string(),
  endsOn: z.string(),
  id: z.string().nullable(),
  status,
  version: z.number().int(),
  submittedAt: z.string().nullable(),
  approvedAt: z.string().nullable(),
  rows: z.array(row),
});
const one = <T extends z.ZodType>(schema: T) => ({ 200: successSchema(schema) });

export function registerTimesheetRoutes(app: FastifyInstance, timesheets: TimesheetService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/timesheets';
  const ok = z.object({});

  routes.get(base, { schema: { response: one(z.array(period)) } }, async (request) =>
    success(request.id, await timesheets.list(actorFrom(request))),
  );

  routes.get(
    `${base}/period`,
    { schema: { querystring: z.object(span), response: one(detail) } },
    async (request) =>
      success(request.id, await timesheets.detail(actorFrom(request), request.query)),
  );

  routes.post(
    `${base}/submit`,
    { schema: { body: z.strictObject(span), response: one(ok) } },
    async (request) => {
      await timesheets.submit(actorFrom(request), request.body);
      return success(request.id, {}, 'Submitted for approval');
    },
  );

  for (const action of ['approve', 'reopen'] as const) {
    routes.post(
      `${base}/${action}`,
      { schema: { body: z.strictObject({ ...span, version }), response: one(ok) } },
      async (request) => {
        const { version: seen, ...chosen } = request.body;
        await timesheets[action](actorFrom(request), chosen, seen);
        return success(request.id, {});
      },
    );
  }
}
