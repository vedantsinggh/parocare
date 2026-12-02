import { z } from 'zod';

/** Form fields hold strings; the API takes null for blank. */

export const required = (label: string, max = 200) =>
  z.string().trim().min(1, `Enter ${label}`).max(max);
export const optional = (max = 200) => z.string().trim().max(max);
export const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email')]);
export const requiredDate = z.iso.date('Choose a date');
export const optionalDate = z.union([z.literal(''), z.iso.date('Choose a date')]);

export function blankToNull(value: string): string | null {
  return value.trim() || null;
}

/** "Lifting, Dementia care" as a list. */
export function toList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

export function formatDate(date: string | null): string {
  if (!date) {
    return '';
  }
  // A calendar date has no timezone; format it as written.
  return new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}
