import { z } from 'zod';
import { paginatedSchema, successSchema } from '../../../shared/http/schemas.js';

export const supportSessionParamsSchema = z.strictObject({ id: z.uuid() });
export const supportSessionAgencyParamsSchema = z.strictObject({ id: z.uuid() });
export const supportSessionStartBodySchema = z.strictObject({ justification: z.string().trim().min(1).max(1000) });
export const supportSessionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  agencyId: z.uuid().optional(),
  status: z.enum(['active', 'expired', 'ended']).optional(),
});
export const supportSessionResponseSchema = z.strictObject({
  id: z.uuid(), tenantId: z.uuid(), operatorId: z.uuid(), justification: z.string(),
  status: z.enum(['active', 'expired', 'ended']), createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(), endedAt: z.iso.datetime().nullable(),
});
export const supportSessionSingleResponseSchema = successSchema(supportSessionResponseSchema);
export const supportSessionListResponseSchema = paginatedSchema(supportSessionResponseSchema);
