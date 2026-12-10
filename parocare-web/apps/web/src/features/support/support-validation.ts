import { isTransientRequestFailure } from '@parocare/api';

export type SupportValidationResult<T> =
  | { kind: 'valid'; value: T }
  | { kind: 'transient' }
  | { kind: 'rejected' };

/** Preserves support context when a request cannot determine the persisted session state. */
export async function attemptSupportValidation<T>(
  validate: () => Promise<T>,
): Promise<SupportValidationResult<T>> {
  try {
    return { kind: 'valid', value: await validate() };
  } catch (error) {
    return isTransientRequestFailure(error) ? { kind: 'transient' } : { kind: 'rejected' };
  }
}
