import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { CREDENTIAL_STATUSES } from '../../../shared/eligibility/credentials.js';
import { MINUTES_PER_DAY } from '../../../shared/eligibility/dates.js';
import { actorFrom } from '../../../shared/http/actor-from.js';
import {
  affectedVisits,
  calendarDate,
  childParams,
  idParams,
  optionalText,
  requiredText,
  saved,
  textList,
  version,
  versionOrNew,
} from '../../../shared/http/fields.js';
import { paginated, success } from '../../../shared/http/response.js';
import { paginatedSchema, pageQueryShape, successSchema } from '../../../shared/http/schemas.js';
import type { CaregiverService } from '../application/caregiver-service.js';
import { CAREGIVER_STATUSES, ENGAGEMENT_TYPES, TIME_OFF_STATUSES } from '../domain/caregiver.js';

const status = z.enum(CAREGIVER_STATUSES);
const engagementType = z.enum(ENGAGEMENT_TYPES);
const timeOffStatus = z.enum(TIME_OFF_STATUSES);
const minute = z.number().int().min(0).max(MINUTES_PER_DAY);

const profileBody = {
  name: requiredText(200),
  email: z.email().max(320).nullable(),
  phone: optionalText(40),
  status,
  skills: textList,
  preferredWeeklyMinutes: z
    .number()
    .int()
    .min(0)
    .max(7 * MINUTES_PER_DAY)
    .nullable(),
};
const engagementBody = {
  type: engagementType,
  startsOn: calendarDate,
  endsOn: calendarDate.nullable(),
  payRateCents: z.number().int().min(1).max(10_000_000).nullable().default(null),
};
const credentialTypeBody = { name: requiredText(150), mandatory: z.boolean() };
const credentialBody = {
  credentialTypeId: z.uuid(),
  reference: optionalText(200),
  issuedOn: calendarDate.nullable(),
  expiresOn: calendarDate.nullable(),
};
const slot = { startMinute: minute, endMinute: minute };
const availabilityBody = {
  weekly: z.array(z.strictObject({ weekday: z.number().int().min(0).max(6), ...slot })).max(50),
  exceptions: z
    .array(z.strictObject({ date: calendarDate, available: z.boolean(), ...slot }))
    .max(200),
};

const caregiver = z.object({
  ...saved,
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  status,
  userId: z.string().nullable(),
  skills: z.array(z.string()),
  preferredWeeklyMinutes: z.number().int().nullable(),
});
const summary = caregiver.extend({
  engagement: engagementType.nullable(),
  credentials: z
    .object({
      expired: z.number().int(),
      expiring: z.number().int(),
      missingMandatory: z.number().int(),
    })
    .nullable(),
});
const engagement = z.object({
  ...saved,
  type: engagementType,
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  payRateCents: z.number().int().nullable(),
});
const credentialType = z.object({ ...saved, name: z.string(), mandatory: z.boolean() });
const credential = z.object({
  ...saved,
  credentialTypeId: z.uuid(),
  typeName: z.string(),
  reference: z.string().nullable(),
  issuedOn: z.string().nullable(),
  expiresOn: z.string().nullable(),
  status: z.enum(CREDENTIAL_STATUSES),
});
const availability = z.object({
  version: z.number().int(),
  weekly: z.array(
    z.object({ weekday: z.number(), startMinute: z.number(), endMinute: z.number() }),
  ),
  exceptions: z.array(
    z.object({
      date: z.string(),
      available: z.boolean(),
      startMinute: z.number(),
      endMinute: z.number(),
    }),
  ),
});
const timeOff = z.object({
  ...saved,
  caregiverId: z.uuid(),
  caregiverName: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  reason: z.string().nullable(),
  status: timeOffStatus,
  decisionReason: z.string().nullable(),
});

const one = <T extends z.ZodType>(schema: T) => ({ 200: successSchema(schema) });
const made = <T extends z.ZodType>(schema: T) => ({ 201: successSchema(schema) });

export function registerCaregiverRoutes(app: FastifyInstance, caregivers: CaregiverService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/caregivers';
  const byId = `${base}/:id`;
  const types = '/api/v1/credential-types';
  const requests = '/api/v1/time-off';
  const params = idParams;

  routes.get(
    base,
    {
      schema: {
        querystring: z.object({ ...pageQueryShape, status: status.optional() }),
        response: { 200: paginatedSchema(summary) },
      },
    },
    async (request) => {
      const { page, pageSize, direction, q, status: filter } = request.query;
      const result = await caregivers.list(actorFrom(request), {
        page,
        pageSize,
        direction,
        ...(q ? { search: q } : {}),
        ...(filter ? { status: filter } : {}),
      });
      return paginated(request.id, result.items, {
        page,
        pageSize,
        totalItems: result.totalItems,
      });
    },
  );

  routes.post(
    base,
    { schema: { body: z.strictObject(profileBody), response: made(caregiver) } },
    async (request, reply) => {
      reply.code(201);
      return success(request.id, await caregivers.create(actorFrom(request), request.body));
    },
  );

  routes.get(byId, { schema: { params, response: one(caregiver) } }, async (request) =>
    success(request.id, await caregivers.get(actorFrom(request), request.params.id)),
  );

  routes.patch(
    byId,
    {
      schema: {
        params,
        body: z.strictObject({ ...profileBody, version }),
        response: one(caregiver),
      },
    },
    async (request) =>
      success(
        request.id,
        await caregivers.update(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.put(
    `${byId}/account`,
    {
      schema: {
        params,
        body: z.strictObject({ userId: z.uuid().nullable(), version }),
        response: one(caregiver),
      },
    },
    async (request) =>
      success(
        request.id,
        await caregivers.linkAccount(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.post(
    `${byId}/invitation`,
    { schema: { params, response: one(caregiver) } },
    async (request) =>
      success(request.id, await caregivers.inviteToSignIn(actorFrom(request), request.params.id)),
  );

  routes.get(
    `${byId}/engagements`,
    { schema: { params, response: one(z.array(engagement)) } },
    async (request) =>
      success(request.id, await caregivers.engagements(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${byId}/engagements`,
    { schema: { params, body: z.strictObject(engagementBody), response: made(engagement) } },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await caregivers.addEngagement(actorFrom(request), request.params.id, request.body),
      );
    },
  );

  routes.patch(
    `${byId}/engagements/:itemId`,
    {
      schema: {
        params: childParams,
        body: z.strictObject({ ...engagementBody, version }),
        response: one(engagement),
      },
    },
    async (request) => {
      const { id, itemId } = request.params;
      return success(
        request.id,
        await caregivers.updateEngagement(actorFrom(request), id, itemId, request.body),
      );
    },
  );

  routes.get(types, { schema: { response: one(z.array(credentialType)) } }, async (request) =>
    success(request.id, await caregivers.credentialTypes(actorFrom(request))),
  );

  routes.post(
    types,
    { schema: { body: z.strictObject(credentialTypeBody), response: made(credentialType) } },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await caregivers.addCredentialType(actorFrom(request), request.body),
      );
    },
  );

  routes.patch(
    `${types}/:id`,
    {
      schema: {
        params,
        body: z.strictObject({ ...credentialTypeBody, version }),
        response: one(credentialType),
      },
    },
    async (request) =>
      success(
        request.id,
        await caregivers.updateCredentialType(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.get(
    `${byId}/credentials`,
    { schema: { params, response: one(z.array(credential)) } },
    async (request) =>
      success(request.id, await caregivers.credentials(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${byId}/credentials`,
    { schema: { params, body: z.strictObject(credentialBody), response: made(credential) } },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await caregivers.addCredential(actorFrom(request), request.params.id, request.body),
      );
    },
  );

  routes.patch(
    `${byId}/credentials/:itemId`,
    {
      schema: {
        params: childParams,
        body: z.strictObject({ ...credentialBody, version }),
        response: one(credential),
      },
    },
    async (request) => {
      const { id, itemId } = request.params;
      return success(
        request.id,
        await caregivers.updateCredential(actorFrom(request), id, itemId, request.body),
      );
    },
  );

  routes.get(
    `${byId}/availability`,
    { schema: { params, response: one(availability) } },
    async (request) => {
      const found = await caregivers.availability(actorFrom(request), request.params.id);
      return success(request.id, found ?? { version: 0, weekly: [], exceptions: [] });
    },
  );

  routes.put(
    `${byId}/availability`,
    {
      schema: {
        params,
        body: z.strictObject({ ...availabilityBody, version: versionOrNew }),
        response: one(availability),
      },
    },
    async (request) =>
      success(
        request.id,
        await caregivers.saveAvailability(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.get(
    requests,
    {
      schema: {
        querystring: z.object({
          status: timeOffStatus.optional(),
          caregiverId: z.uuid().optional(),
        }),
        response: one(z.array(timeOff)),
      },
    },
    async (request) => {
      const { status: filter, caregiverId } = request.query;
      return success(
        request.id,
        await caregivers.timeOff(actorFrom(request), {
          ...(filter ? { status: filter } : {}),
          ...(caregiverId ? { caregiverId } : {}),
        }),
      );
    },
  );

  routes.post(
    `${byId}/time-off`,
    {
      schema: {
        params,
        body: z.strictObject({
          startsOn: calendarDate,
          endsOn: calendarDate,
          reason: optionalText(500),
        }),
        response: made(timeOff),
      },
    },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await caregivers.requestTimeOff(actorFrom(request), request.params.id, request.body),
      );
    },
  );

  routes.get(
    `${requests}/:id/impact`,
    { schema: { params, response: one(affectedVisits) } },
    async (request) =>
      success(request.id, await caregivers.timeOffImpact(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${requests}/:id/decision`,
    {
      schema: {
        params,
        body: z
          .strictObject({
            decision: z.enum(['approved', 'declined']),
            reason: optionalText(500).optional(),
            version,
          })
          .refine(
            (value) => value.decision !== 'declined' || Boolean(value.reason?.trim()),
            { path: ['reason'], message: 'Enter a reason for declining' },
          ),
        response: one(timeOff),
      },
    },
    async (request) =>
      success(
        request.id,
        await caregivers.decideTimeOff(actorFrom(request), request.params.id, request.body),
      ),
  );
}
