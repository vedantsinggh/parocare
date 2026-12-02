import { z } from 'zod';

import type { Field } from '../../records/form-dialog';
import { blankToNull, optional, optionalEmail, required, toList } from '../../records/values';
import type { Caregiver } from './model';

export const profileSchema = z.object({
  name: required('a name'),
  email: optionalEmail,
  phone: optional(40),
  status: z.enum(['active', 'inactive']),
  skills: optional(2000),
  // Text, so that blank stays blank instead of becoming zero.
  preferredHours: z
    .string()
    .trim()
    .refine((value) => {
      const hours = Number(value);
      return !value || (hours >= 0 && hours <= 168 && Number.isInteger(hours * 60));
    }, 'Use 0 to 168 hours, or leave blank'),
});
export type ProfileValues = z.infer<typeof profileSchema>;

export const profileFields: readonly Field[] = [
  { name: 'name', label: 'Full name' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  {
    name: 'status',
    label: 'Status',
    type: 'select',
    options: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
    ],
  },
  { name: 'skills', label: 'Skills', hint: 'Separate with commas' },
  {
    name: 'preferredHours',
    label: 'Preferred weekly hours',
    hint: 'For suggestions only, not a legal limit',
  },
];

export function profileValues(caregiver?: Caregiver): ProfileValues {
  const minutes = caregiver?.preferredWeeklyMinutes ?? null;
  return {
    name: caregiver?.name ?? '',
    email: caregiver?.email ?? '',
    phone: caregiver?.phone ?? '',
    status: caregiver?.status ?? 'active',
    skills: caregiver?.skills.join(', ') ?? '',
    preferredHours: minutes === null ? '' : String(minutes / 60),
  };
}

export function profileBody(values: ProfileValues) {
  return {
    name: values.name,
    email: blankToNull(values.email),
    phone: blankToNull(values.phone),
    status: values.status,
    skills: toList(values.skills),
    preferredWeeklyMinutes: values.preferredHours
      ? Math.round(Number(values.preferredHours) * 60)
      : null,
  };
}
