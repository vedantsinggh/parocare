import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFrom } from '../../../shared/http/actor-from.js';
import { paginated, success } from '../../../shared/http/response.js';
import { paginatedSchema, pageQueryShape, successSchema } from '../../../shared/http/schemas.js';
import type { InboxService } from '../application/inbox-service.js';

const { page, pageSize } = pageQueryShape;
const listQuery = z.object({
  page,
  pageSize,
  unreadOnly: z.enum(['true', 'false']).default('false'),
});
const pageQuery = z.object({ page, pageSize });
const params = z.strictObject({ id: z.uuid() });

const notificationSchema = z.object({
  id: z.uuid(),
  category: z.enum(['staff', 'schedule', 'coverage', 'verification', 'delivery']),
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
});
const followUpSchema = z.object({
  id: z.uuid(),
  kind: z.string(),
  recipientName: z.string(),
  recipientEmail: z.string(),
  attempts: z.number().int(),
  lastAttemptAt: z.iso.datetime(),
});
const empty = { 200: successSchema(z.object({})) };

export function registerNotificationRoutes(app: FastifyInstance, inbox: InboxService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/notifications';

  routes.get(
    base,
    { schema: { querystring: listQuery, response: { 200: paginatedSchema(notificationSchema) } } },
    async (request) => {
      const { unreadOnly, ...query } = request.query;
      const result = await inbox.list(actorFrom(request), {
        ...query,
        unreadOnly: unreadOnly === 'true',
      });
      return paginated(request.id, result.items, { ...query, totalItems: result.totalItems });
    },
  );

  routes.get(
    `${base}/unread-count`,
    { schema: { response: { 200: successSchema(z.object({ unread: z.number().int() })) } } },
    async (request) => success(request.id, { unread: await inbox.unreadCount(actorFrom(request)) }),
  );

  routes.post(`${base}/:id/read`, { schema: { params, response: empty } }, async (request) => {
    await inbox.markRead(actorFrom(request), request.params.id);
    return success(request.id, {});
  });

  routes.post(`${base}/read-all`, { schema: { response: empty } }, async (request) => {
    await inbox.markAllRead(actorFrom(request));
    return success(request.id, {});
  });

  routes.get(
    `${base}/follow-ups`,
    { schema: { querystring: pageQuery, response: { 200: paginatedSchema(followUpSchema) } } },
    async (request) => {
      const result = await inbox.followUps(actorFrom(request), request.query);
      return paginated(request.id, result.items, {
        ...request.query,
        totalItems: result.totalItems,
      });
    },
  );

  routes.post(
    `${base}/follow-ups/:id/resolve`,
    {
      schema: {
        params,
        body: z.strictObject({ note: z.string().max(500).default('') }),
        response: empty,
      },
    },
    async (request) => {
      await inbox.resolve(actorFrom(request), request.params.id, request.body.note);
      return success(request.id, {}, 'Marked as followed up');
    },
  );

  routes.post(
    `${base}/follow-ups/:id/retry`,
    { schema: { params, response: empty } },
    async (request) => {
      await inbox.retry(actorFrom(request), request.params.id);
      return success(request.id, {}, 'Sending again');
    },
  );
}
