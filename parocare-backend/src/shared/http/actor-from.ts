import type { FastifyRequest } from 'fastify';

import { AuthenticationError } from '../errors/domain-error.js';
import type { ActorContext, OperatorPrincipal } from './actor.js';

export function actorFrom(request: FastifyRequest): ActorContext {
  if (!request.actor) {
    throw new AuthenticationError();
  }
  return { ...request.actor, requestId: request.id };
}

export function operatorFrom(request: FastifyRequest): OperatorPrincipal {
  if (!request.operator) {
    throw new AuthenticationError();
  }
  return request.operator;
}
