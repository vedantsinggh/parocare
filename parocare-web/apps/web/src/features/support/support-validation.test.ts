// @vitest-environment jsdom
import { ApiError } from '@parocare/api';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { activateSupportAccess, beginSupportReconnect, leaveSupportMode, pauseSupportAccess, persistSupportAccess, readStoredSupportAccess, readStoredSupportTerminal } from './access-state';
import { attemptSupportValidation } from './support-validation';

const access = {
  sessionId: 'support-id',
  tenantId: 'agency-id',
  operatorId: 'operator-id',
  operatorName: 'Operator',
  agencyName: 'Agency',
  expiresAt: '2026-12-10T12:00:00.000Z',
};

describe('support access validation', () => {
  afterEach(() => leaveSupportMode());

  it('keeps persisted context after a network failure and activates it after a later successful validation', async () => {
    persistSupportAccess(access);
    beginSupportReconnect(access.sessionId);
    const validate = vi.fn()
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'Could not reach the server'))
      .mockResolvedValueOnce({ name: access.agencyName });

    const first = await attemptSupportValidation(validate);
    expect(first).toEqual({ kind: 'transient' });
    pauseSupportAccess();
    expect(readStoredSupportAccess()).toEqual(access);
    expect(readStoredSupportTerminal()).toBeNull();

    beginSupportReconnect(access.sessionId);
    const second = await attemptSupportValidation(validate);
    expect(second).toEqual({ kind: 'valid', value: { name: access.agencyName } });
    if (second.kind === 'valid') activateSupportAccess(access);
    expect(readStoredSupportTerminal()).toBeNull();
    expect(readStoredSupportAccess()).toEqual(access);
    expect(validate).toHaveBeenCalledTimes(2);
  });

  it('treats abort and timeout as transient', async () => {
    const abort = new DOMException('Request timed out', 'TimeoutError');
    const validate = vi.fn().mockRejectedValue(abort);

    await expect(attemptSupportValidation(validate)).resolves.toEqual({ kind: 'transient' });
    expect(validate).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404, 422])('rejects definitive HTTP %i validation failures', async (status) => {
    const validate = vi.fn().mockRejectedValue(new ApiError('SESSION_INVALID', 'Rejected', null, status));

    await expect(attemptSupportValidation(validate)).resolves.toEqual({ kind: 'rejected' });
  });
});
