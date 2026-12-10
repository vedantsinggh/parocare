import { z } from 'zod';

const MIN_HOURS = 0.25;
const MAX_HOURS = 168;

export const settingsSchema = z.object({
  name: z.string().trim().min(1, 'Enter the agency name').max(200),
  timezone: z.string().min(1),
  opsEmail: z.union([z.literal(''), z.email('Enter a valid email')]),
  // Text, so that blank stays blank instead of becoming zero.
  offerDeadlineHours: z
    .string()
    .trim()
    .refine((value) => {
      if (!value) {
        return true;
      }
      const hours = Number(value);
      return hours >= MIN_HOURS && hours <= MAX_HOURS && Number.isInteger(hours * 60);
    }, 'Use 0.25 to 168 hours, or leave blank'),
  tolerance: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && Number(value) <= 240, 'Use 0 to 240 minutes'),
  timesheetPeriod: z.enum(['weekly', 'biweekly', 'semimonthly']),
  timesheetAnchor: z.iso
    .date('Choose a date')
    .refine((value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1, 'Choose a Monday'),
});

export const PERIODS = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every two weeks' },
  { value: 'semimonthly', label: 'Twice a month (1st to 15th, 16th to month end)' },
] as const;

export type SettingsForm = z.infer<typeof settingsSchema>;

type Stored = {
  name: string;
  timezone: string;
  opsEmail: string | null;
  offerDeadlineMinutes: number | null;
  visitToleranceMinutes: number;
  timesheetPeriod: SettingsForm['timesheetPeriod'];
  timesheetAnchor: string;
};

export function toForm(stored: Stored): SettingsForm {
  return {
    name: stored.name,
    timezone: stored.timezone,
    opsEmail: stored.opsEmail ?? '',
    offerDeadlineHours:
      stored.offerDeadlineMinutes === null ? '' : String(stored.offerDeadlineMinutes / 60),
    tolerance: String(stored.visitToleranceMinutes),
    timesheetPeriod: stored.timesheetPeriod,
    timesheetAnchor: stored.timesheetAnchor,
  };
}

export function fromForm(form: SettingsForm): Stored {
  return {
    name: form.name,
    timezone: form.timezone,
    opsEmail: form.opsEmail || null,
    offerDeadlineMinutes: form.offerDeadlineHours
      ? Math.round(Number(form.offerDeadlineHours) * 60)
      : null,
    visitToleranceMinutes: Number(form.tolerance),
    timesheetPeriod: form.timesheetPeriod,
    timesheetAnchor: form.timesheetAnchor,
  };
}
