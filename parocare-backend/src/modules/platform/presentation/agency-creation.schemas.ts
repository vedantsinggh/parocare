import { z } from 'zod';

import { successSchema } from '../../../shared/http/schemas.js';

const nameSchema = z.string().trim().min(1).max(200);
const ownerEmailSchema = z.string().trim().pipe(z.email().max(320));

export const agencyCreationBodySchema = z.strictObject({
  agencyName: nameSchema,
  ownerEmail: ownerEmailSchema,
  ownerName: nameSchema,
});

export const agencyCreationResponseSchema = successSchema(
  z.strictObject({
    agencyId: z.uuid(),
    agencyName: z.string(),
    status: z.literal('active'),
    ownerInvitationStatus: z.literal('queued'),
  }),
);
