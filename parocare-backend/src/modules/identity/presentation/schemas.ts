import { z } from 'zod';

import { AGENCY_PERMISSIONS } from '../../../shared/auth/permissions.js';
import { pageQueryShape } from '../../../shared/http/schemas.js';
import { ACCOUNT_STATUSES } from '../domain/account.js';
import { ACCOUNT_SORT_FIELDS } from '../domain/repositories.js';
import { ROLE_KEYS } from '../domain/roles.js';

const email = z.email().max(320);
const name = z.string().trim().min(1).max(200);
const token = z.string().min(20).max(200);
// bcrypt reads only the first 72 bytes.
const newPassword = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Password is too long');
const version = z.number().int().positive();

const grantsShape = {
  roles: z.array(z.enum(ROLE_KEYS)).min(1),
  extraPermissions: z
    .array(z.string().refine((value) => AGENCY_PERMISSIONS.includes(value), 'Unknown permission'))
    .max(AGENCY_PERMISSIONS.length)
    .default([]),
};

export const loginBodySchema = z.strictObject({ email, password: z.string().min(1).max(200) });
export const tokenBodySchema = z.strictObject({ token });
export const activateBodySchema = z.strictObject({ token, name, password: newPassword });
export const forgotPasswordBodySchema = z.strictObject({ email });
export const resetPasswordBodySchema = z.strictObject({ token, password: newPassword });

export const inviteBodySchema = z.strictObject({ email, name, ...grantsShape });
export const renameBodySchema = z.strictObject({ name, version });
export const grantsBodySchema = z.strictObject({ ...grantsShape, version });
export const versionBodySchema = z.strictObject({ version });
export const accountParamsSchema = z.strictObject({ id: z.uuid() });
export const accountListQuerySchema = z.object({
  ...pageQueryShape,
  sort: z.enum(ACCOUNT_SORT_FIELDS).default('created_at'),
  status: z.enum(ACCOUNT_STATUSES).optional(),
});

const accountShape = {
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  status: z.enum(ACCOUNT_STATUSES),
  roles: z.array(z.enum(ROLE_KEYS)),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const accountSchema = z.object(accountShape);
export const accountDetailSchema = z.object({
  ...accountShape,
  extraPermissions: z.array(z.string()),
  effectivePermissions: z.array(z.string()),
});
export const roleListSchema = z.array(
  z.object({ key: z.enum(ROLE_KEYS), label: z.string(), permissions: z.array(z.string()) }),
);

export const profileSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  tenantId: z.uuid(),
  agencyName: z.string(),
  roles: z.array(z.enum(ROLE_KEYS)),
  permissions: z.array(z.string()),
});
export const signedInSchema = z.object({ accessToken: z.string(), profile: profileSchema });

export const operatorSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  permissions: z.array(z.string()),
});
export const operatorSignedInSchema = z.object({
  accessToken: z.string(),
  profile: operatorSchema,
});

export const invitationSchema = z.object({
  email: z.email(),
  name: z.string(),
  agencyName: z.string(),
});
export const emptySchema = z.object({});
