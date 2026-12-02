import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import {
  affectedVisits,
  calendarDate,
  childParams,
  idList,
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
import type { ClientService } from '../application/client-service.js';
import { CLIENT_STATUSES, type StatusChange } from '../domain/client.js';

const clientBody = {
  name: requiredText(200),
  preferredName: optionalText(200),
  dateOfBirth: calendarDate.nullable(),
  serviceNotes: optionalText(5000),
};
const contactBody = {
  name: requiredText(200),
  relationship: optionalText(100),
  phone: optionalText(40),
  email: z.email().max(320).nullable(),
  isPrimary: z.boolean(),
  canAuthorize: z.boolean(),
  authorityNote: optionalText(500),
};
const locationBody = {
  label: requiredText(100),
  addressLine1: requiredText(200),
  addressLine2: optionalText(200),
  city: requiredText(100),
  province: requiredText(50),
  postalCode: requiredText(20),
  accessNotes: optionalText(2000),
  isPrimary: z.boolean(),
};
const requirementsBody = {
  serviceType: optionalText(200),
  careNotes: optionalText(5000),
  requiredCredentialTypeIds: idList,
  requiredSkills: textList,
  excludedCaregiverIds: idList,
};

const status = z.enum(CLIENT_STATUSES);
const client = z.object({
  ...saved,
  status,
  name: z.string(),
  preferredName: z.string().nullable(),
  dateOfBirth: z.string().nullable(),
  serviceNotes: z.string().nullable(),
});
const summary = client.extend({
  primaryContact: z.string().nullable(),
  locationCount: z.number().int(),
});
const contact = z.object({
  ...saved,
  name: z.string(),
  relationship: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  isPrimary: z.boolean(),
  canAuthorize: z.boolean(),
  authorityNote: z.string().nullable(),
});
const location = z.object({
  ...saved,
  label: z.string(),
  addressLine1: z.string(),
  addressLine2: z.string().nullable(),
  city: z.string(),
  province: z.string(),
  postalCode: z.string(),
  accessNotes: z.string().nullable(),
  isPrimary: z.boolean(),
});
const requirements = z.object({
  version: z.number().int(),
  serviceType: z.string().nullable(),
  careNotes: z.string().nullable(),
  requiredCredentialTypeIds: z.array(z.string()),
  requiredSkills: z.array(z.string()),
  excludedCaregiverIds: z.array(z.string()),
});
const statusChange = z.object({
  id: z.uuid(),
  fromStatus: status.nullable(),
  toStatus: status,
  reason: z.string(),
  changedAt: z.iso.datetime(),
});

const NO_REQUIREMENTS = {
  version: 0,
  serviceType: null,
  careNotes: null,
  requiredCredentialTypeIds: [],
  requiredSkills: [],
  excludedCaregiverIds: [],
};

function changeView(change: StatusChange) {
  return { ...change, changedAt: change.createdAt.toISOString() };
}

const one = <T extends z.ZodType>(schema: T) => ({ 200: successSchema(schema) });
const made = <T extends z.ZodType>(schema: T) => ({ 201: successSchema(schema) });

export function registerClientRoutes(app: FastifyInstance, clients: ClientService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/clients';
  const byId = `${base}/:id`;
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
      const result = await clients.list(actorFrom(request), {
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
    {
      schema: {
        body: z.strictObject({ ...clientBody, status: z.enum(['inquiry', 'active']) }),
        response: made(client),
      },
    },
    async (request, reply) => {
      reply.code(201);
      return success(request.id, await clients.create(actorFrom(request), request.body));
    },
  );

  routes.get(byId, { schema: { params, response: one(client) } }, async (request) =>
    success(request.id, await clients.get(actorFrom(request), request.params.id)),
  );

  routes.patch(
    byId,
    {
      schema: { params, body: z.strictObject({ ...clientBody, version }), response: one(client) },
    },
    async (request) =>
      success(
        request.id,
        await clients.update(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.get(
    `${byId}/status-impact`,
    { schema: { params, response: one(affectedVisits) } },
    async (request) =>
      success(request.id, await clients.statusImpact(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${byId}/status`,
    {
      schema: {
        params,
        body: z.strictObject({ status, reason: requiredText(500), version }),
        response: one(client),
      },
    },
    async (request) =>
      success(
        request.id,
        await clients.changeStatus(actorFrom(request), request.params.id, request.body),
      ),
  );

  routes.get(
    `${byId}/status-history`,
    { schema: { params, response: one(z.array(statusChange)) } },
    async (request) => {
      const changes = await clients.statusHistory(actorFrom(request), request.params.id);
      return success(request.id, changes.map(changeView));
    },
  );

  routes.get(
    `${byId}/contacts`,
    { schema: { params, response: one(z.array(contact)) } },
    async (request) =>
      success(request.id, await clients.contacts(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${byId}/contacts`,
    { schema: { params, body: z.strictObject(contactBody), response: made(contact) } },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await clients.addContact(actorFrom(request), request.params.id, request.body),
      );
    },
  );

  routes.patch(
    `${byId}/contacts/:itemId`,
    {
      schema: {
        params: childParams,
        body: z.strictObject({ ...contactBody, version }),
        response: one(contact),
      },
    },
    async (request) => {
      const { id, itemId } = request.params;
      return success(
        request.id,
        await clients.updateContact(actorFrom(request), id, itemId, request.body),
      );
    },
  );

  routes.delete(
    `${byId}/contacts/:itemId`,
    { schema: { params: childParams, response: one(z.object({})) } },
    async (request) => {
      await clients.removeContact(actorFrom(request), request.params.id, request.params.itemId);
      return success(request.id, {}, 'Contact removed');
    },
  );

  routes.get(
    `${byId}/locations`,
    { schema: { params, response: one(z.array(location)) } },
    async (request) =>
      success(request.id, await clients.locations(actorFrom(request), request.params.id)),
  );

  routes.post(
    `${byId}/locations`,
    { schema: { params, body: z.strictObject(locationBody), response: made(location) } },
    async (request, reply) => {
      reply.code(201);
      return success(
        request.id,
        await clients.addLocation(actorFrom(request), request.params.id, request.body),
      );
    },
  );

  routes.patch(
    `${byId}/locations/:itemId`,
    {
      schema: {
        params: childParams,
        body: z.strictObject({ ...locationBody, version }),
        response: one(location),
      },
    },
    async (request) => {
      const { id, itemId } = request.params;
      return success(
        request.id,
        await clients.updateLocation(actorFrom(request), id, itemId, request.body),
      );
    },
  );

  routes.get(
    `${byId}/requirements`,
    { schema: { params, response: one(requirements) } },
    async (request) => {
      const found = await clients.requirements(actorFrom(request), request.params.id);
      return success(request.id, found ?? NO_REQUIREMENTS);
    },
  );

  routes.put(
    `${byId}/requirements`,
    {
      schema: {
        params,
        body: z.strictObject({ ...requirementsBody, version: versionOrNew }),
        response: one(requirements),
      },
    },
    async (request) =>
      success(
        request.id,
        await clients.saveRequirements(actorFrom(request), request.params.id, request.body),
      ),
  );
}
