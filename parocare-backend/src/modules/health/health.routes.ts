import type { FastifyInstance } from 'fastify';

import { failure, success } from '../../shared/http/response.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  checkDatabase: () => Promise<boolean>,
): void {
  app.get('/health', { config: { public: true } }, async (request, reply) => {
    return reply.send(success(request.id, { status: 'up' }));
  });

  app.get('/ready', { config: { public: true } }, async (request, reply) => {
    const ready = await checkDatabase();
    if (!ready) {
      return reply.status(503).send(failure(request.id, 'NOT_READY', 'Database is unavailable'));
    }
    return reply.send(success(request.id, { status: 'ready' }));
  });
}
