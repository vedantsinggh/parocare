// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import {
  activateSupportAccess,
  beginSupportReconnect,
  endSupportAccess,
  getSupportSessionHeaders,
  hasStoredSupportContext,
  leaveSupportMode,
  pauseSupportAccess,
  persistSupportAccess,
  readStoredSupportAccess,
  readStoredSupportTerminal,
} from './access-state';

const access = {
  sessionId: 'session-id',
  tenantId: 'target-agency-id',
  operatorId: 'operator-id',
  operatorName: 'Platform Operator',
  agencyName: 'Target Agency',
  expiresAt: '2026-12-10T12:00:00.000Z',
};

afterEach(() => {
  leaveSupportMode();
});

describe('agency support access state', () => {
  it('sends only the persisted session ID as the API support header', () => {
    activateSupportAccess(access);

    expect(getSupportSessionHeaders()).toEqual({ 'x-support-session-id': access.sessionId });
    expect(readStoredSupportAccess()).toEqual(access);
    expect(window.location.href).not.toContain(access.sessionId);
    expect(window.sessionStorage.getItem('parocare.web.supportContext')).not.toContain('accessToken');
  });

  it('can reconnect after refresh without persisting an operator token', () => {
    window.sessionStorage.setItem('parocare.web.supportContext', JSON.stringify(access));
    beginSupportReconnect(access.sessionId);

    expect(getSupportSessionHeaders()).toEqual({ 'x-support-session-id': access.sessionId });
    expect(readStoredSupportAccess()).toEqual(access);
  });

  it('retains safe session metadata after a transient failure and can reactivate after validation', () => {
    persistSupportAccess(access);
    beginSupportReconnect(access.sessionId);
    pauseSupportAccess();

    expect(readStoredSupportAccess()).toEqual(access);
    expect(readStoredSupportTerminal()).toBeNull();
    expect(getSupportSessionHeaders()).toEqual({});

    beginSupportReconnect(access.sessionId);
    activateSupportAccess(access);
    expect(readStoredSupportAccess()).toEqual(access);
    expect(readStoredSupportTerminal()).toBeNull();
    expect(getSupportSessionHeaders()).toEqual({ 'x-support-session-id': access.sessionId });
  });

  it.each(['ended', 'expired', 'unavailable'] as const)(
    'clears request context and preserves the explicit %s transition across refresh',
    (status) => {
      activateSupportAccess(access);
      endSupportAccess(status);

      expect(getSupportSessionHeaders()).toEqual({});
      expect(readStoredSupportAccess()).toBeNull();
      expect(readStoredSupportTerminal()).toBe(status);
      expect(hasStoredSupportContext()).toBe(true);

      leaveSupportMode();
      expect(readStoredSupportTerminal()).toBeNull();
      expect(hasStoredSupportContext()).toBe(false);
    },
  );
});
