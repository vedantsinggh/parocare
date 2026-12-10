import { z } from 'zod';

import { successSchema } from '../../../shared/http/schemas.js';

export const agencyLifecycleParamsSchema = z.strictObject({ id: z.uuid() });
export const agencyLifecycleBodySchema = z.strictObject({
  expectedVersion: z.number().int().positive(),
});

export const agencyLifecycleResponseSchema = successSchema(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    status: z.enum(['active', 'suspended']),
    updatedAt: z.iso.datetime(),
    updatedBy: z.uuid().nullable(),
    version: z.number().int(),
  }),
);
