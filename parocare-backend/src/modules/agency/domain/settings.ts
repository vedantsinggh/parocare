import { isTimezone } from '../../../shared/time/zoned.js';
import { ValidationError } from '../../../shared/errors/domain-error.js';

export const MIN_OFFER_DEADLINE_MINUTES = 15;
export const MAX_OFFER_DEADLINE_MINUTES = 7 * 24 * 60;

export type SettingsValues = {
  name: string;
  timezone: string;
  opsEmail: string | null;
  /** Null until the agency chooses. Nothing assumes a default. */
  offerDeadlineMinutes: number | null;
  /** How far off schedule a visit may run before someone reviews it. */
  visitToleranceMinutes: number;
  timesheetPeriod: 'weekly' | 'biweekly' | 'semimonthly';
  /** A Monday that weekly and two-weekly periods count from. */
  timesheetAnchor: string;
};

export type Settings = SettingsValues & { version: number };

export function validateSettings(input: SettingsValues): SettingsValues {
  const name = input.name.trim();
  if (!name) {
    throw new ValidationError('Agency name is required');
  }
  if (!isTimezone(input.timezone)) {
    throw new ValidationError('Unknown timezone');
  }
  const deadline = input.offerDeadlineMinutes;
  if (
    deadline !== null &&
    (!Number.isInteger(deadline) ||
      deadline < MIN_OFFER_DEADLINE_MINUTES ||
      deadline > MAX_OFFER_DEADLINE_MINUTES)
  ) {
    throw new ValidationError('The offer deadline must be between 15 minutes and 7 days');
  }
  if (
    !Number.isInteger(input.visitToleranceMinutes) ||
    input.visitToleranceMinutes < 0 ||
    input.visitToleranceMinutes > 240
  ) {
    throw new ValidationError('The tolerance must be between 0 and 240 minutes');
  }
  if (new Date(`${input.timesheetAnchor}T00:00:00Z`).getUTCDay() !== 1) {
    throw new ValidationError('Pay periods must start on a Monday');
  }
  return { ...input, name, opsEmail: input.opsEmail?.trim().toLowerCase() || null };
}

export interface SettingsRepository {
  find(tenantId: string): Promise<Settings | null>;
  /** False when the stored version is not `expectedVersion`. */
  update(
    tenantId: string,
    values: SettingsValues,
    expectedVersion: number,
    actorId: string,
    at: Date,
  ): Promise<boolean>;
}
