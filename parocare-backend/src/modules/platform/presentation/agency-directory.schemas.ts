import { z } from 'zod';

import { paginatedSchema, successSchema } from '../../../shared/http/schemas.js';

export const agencyDirectoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

export const agencyDirectoryIdParamsSchema = z.strictObject({ id: z.uuid() });

export const agencyDirectoryEntrySchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(['active', 'suspended']),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  version: z.number().int(),
});

export const agencyDirectoryDetailsSchema = z.strictObject({
  ...agencyDirectoryEntrySchema.shape,
  updatedBy: z.uuid().nullable(),
});

export const agencyDirectoryResponseSchema = paginatedSchema(agencyDirectoryEntrySchema);
export const agencyDirectoryDetailsResponseSchema = successSchema(agencyDirectoryDetailsSchema);
