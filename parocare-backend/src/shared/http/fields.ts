import { z } from 'zod';

/** Request and response fields shared by record routes. */

export const requiredText = (max: number) => z.string().trim().min(1).max(max);
/** Absent values are null, never an empty string. */
export const optionalText = (max: number) => requiredText(max).nullable();
export const calendarDate = z.iso.date();
export const version = z.number().int().positive();
/** Zero saves a record that does not exist yet. */
export const versionOrNew = z.number().int().min(0);
export const idParams = z.strictObject({ id: z.uuid() });
export const childParams = z.strictObject({ id: z.uuid(), itemId: z.uuid() });
export const idList = z.array(z.uuid()).max(200);
export const textList = z.array(requiredText(100)).max(50);

export const saved = { id: z.uuid(), version: z.number().int() };

export const affectedVisits = z.array(
  z.object({
    visitId: z.uuid(),
    date: z.string(),
    startMinute: z.number().int(),
    clientName: z.string(),
  }),
);
