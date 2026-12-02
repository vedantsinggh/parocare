import type { ActorContext } from '../../../shared/http/actor.js';
import type { Visit } from '../domain/visit.js';

export type VisitChange = { before: Visit; after: Visit };

/** Told, inside the same unit of work, when a visit changes. Coverage closes stale offers. */
export type VisitListener = (actor: ActorContext, change: VisitChange) => Promise<void>;
