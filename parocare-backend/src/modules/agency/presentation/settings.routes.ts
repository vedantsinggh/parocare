import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import { success } from '../../../shared/http/response.js';
import { successSchema } from '../../../shared/http/schemas.js';
import { isTimezone } from '../../../shared/time/zoned.js';
import type { SettingsService } from '../application/settings-service.js';
import { MAX_OFFER_DEADLINE_MINUTES, MIN_OFFER_DEADLINE_MINUTES } from '../domain/settings.js';

const values = {
  name: z.string().trim().min(1).max(200),
  timezone: z.string().max(64).refine(isTimezone, 'Unknown timezone'),
  opsEmail: z.email().max(320).nullable(),
  offerDeadlineMinutes: z
    .number()
    .int()
    .min(MIN_OFFER_DEADLINE_MINUTES)
    .max(MAX_OFFER_DEADLINE_MINUTES)
    .nullable(),
  visitToleranceMinutes: z.number().int().min(0).max(240),
  timesheetPeriod: z.enum(['weekly', 'biweekly', 'semimonthly']),
  timesheetAnchor: z.iso.date(),
  version: z.number().int().positive(),
};
const settingsSchema = z.object({
  name: z.string(),
  timezone: z.string(),
  opsEmail: z.string().nullable(),
  offerDeadlineMinutes: z.number().int().nullable(),
  visitToleranceMinutes: z.number().int(),
  timesheetPeriod: z.enum(['weekly', 'biweekly', 'semimonthly']),
  timesheetAnchor: z.string(),
  version: z.number().int(),
});

export function registerSettingsRoutes(app: FastifyInstance, settings: SettingsService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const url = '/api/v1/agency/settings';
  const response = { 200: successSchema(settingsSchema) };

  routes.get(url, { schema: { response } }, async (request) =>
    success(request.id, await settings.get(actorFrom(request))),
  );

  routes.put(url, { schema: { body: z.strictObject(values), response } }, async (request) =>
    success(request.id, await settings.update(actorFrom(request), request.body), 'Settings saved'),
  );
}
