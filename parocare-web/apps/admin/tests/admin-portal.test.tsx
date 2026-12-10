import { ApiError } from '@parocare/api';
import { SessionProvider, createSessionStore } from '@parocare/auth';
import { PlatformPermission } from '@parocare/permissions/platform';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgencyCreateForm } from '../src/features/platform/agencies/agency-create-form';
import { AgencyDetail } from '../src/features/platform/agencies/agency-detail';
import { agenciesApi } from '../src/features/platform/agencies/api';
import { LoginForm } from '../src/features/auth/login-form';
import { SupportSessionDetail } from '../src/features/platform/supportSessions/support-session-detail';
import { supportAgencyApi, supportSessionsApi } from '../src/features/platform/supportSessions/api';
import { SupportSessionProvider, useSupportSession } from '../src/features/platform/supportSessions/support-session-context';
import type { SupportSession } from '../src/features/platform/supportSessions/types';
import { authClient } from '../src/lib/api';
import { sessionStore } from '../src/lib/session';
import { testRouter as router } from './next-navigation';

const sessionFixture: SupportSession = {
  id: 'support-session-id',
  tenantId: 'agency-id',
  operatorId: 'operator-id',
  justification: 'Customer requested support',
  status: 'active',
  createdAt: '2026-02-01T10:00:00.000Z',
  expiresAt: '2026-02-01T11:00:00.000Z',
  endedAt: null,
};

function authenticated(permissions: readonly string[] = Object.values(PlatformPermission.agencies)) {
  sessionStore.getState().setSession('platform-access-token', {
    id: 'operator-id',
    email: 'operator@example.test',
    name: 'Platform Operator',
    permissions,
  });
}

function renderAdmin(node: ReactNode, permissions?: readonly string[]) {
  if (permissions) authenticated(permissions);
  const store = createSessionStore();
  store.getState().setSession('platform-access-token', {
    id: 'operator-id',
    email: 'operator@example.test',
    name: 'Platform Operator',
    permissions: permissions ?? Object.values(PlatformPermission.agencies),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider store={store}>
      <QueryClientProvider client={client}>
        <SupportSessionProvider>{node}</SupportSessionProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(router, 'push');
  vi.spyOn(router, 'replace');
  vi.mocked(router.push).mockReset();
  vi.mocked(router.replace).mockReset();
  router.params = {};
  sessionStore.getState().clearSession();
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('admin operator authentication', () => {
  it('signs in through the platform auth client and navigates to agencies', async () => {
    const user = userEvent.setup();
    vi.spyOn(authClient, 'signIn').mockResolvedValue();
    const store = createSessionStore();
    store.getState().clearSession();
    render(<SessionProvider store={store}><LoginForm /></SessionProvider>);

    await user.type(screen.getByLabelText(/^Email/), 'operator@example.test');
    await user.type(screen.getByLabelText(/^Password/), 'not-shown-in-url');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(authClient.signIn).toHaveBeenCalledWith('login', {
      email: 'operator@example.test',
      password: 'not-shown-in-url',
    }));
    expect(router.replace).toHaveBeenCalledWith('/agencies');
  });

  it('shows an authentication error without echoing the password', async () => {
    const user = userEvent.setup();
    vi.spyOn(authClient, 'signIn').mockRejectedValue(new ApiError('UNAUTHENTICATED', 'Email or password is incorrect', null, 401));
    const store = createSessionStore();
    store.getState().clearSession();
    render(<SessionProvider store={store}><LoginForm /></SessionProvider>);
    await user.type(screen.getByLabelText(/^Email/), 'operator@example.test');
    await user.type(screen.getByLabelText(/^Password/), 'secret-value');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Email or password is incorrect');
    expect(screen.getByRole('alert').textContent).not.toContain('secret-value');
  });
});

describe('platform permissions and agency workflow', () => {
  it('hides agency creation without the create permission', () => {
    renderAdmin(<AgencyCreateForm />, [PlatformPermission.agencies.read]);
    expect(screen.getByText('You don’t have permission to create agencies')).toBeTruthy();
    expect(screen.queryByLabelText('Agency name')).toBeNull();
  });

  it('creates an agency and submits the owner invitation fields', async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(agenciesApi, 'create').mockResolvedValue({
      agencyId: 'new-agency',
      agencyName: 'New Agency',
      status: 'active',
      ownerInvitationStatus: 'queued',
    });
    renderAdmin(<AgencyCreateForm />, [PlatformPermission.agencies.create]);

    await user.type(screen.getByLabelText(/^Agency name/), 'New Agency');
    await user.type(screen.getByLabelText(/^Owner name/), 'Agency Owner');
    await user.type(screen.getByLabelText(/^Owner email/), 'owner@example.test');
    await user.click(screen.getByRole('button', { name: 'Create agency and invite owner' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      agencyName: 'New Agency',
      ownerName: 'Agency Owner',
      ownerEmail: 'owner@example.test',
    }));
    expect(router.push).toHaveBeenCalledWith('/agencies/new-agency?created=1');
  });

  it('requires confirmation and uses the expected version for suspension', async () => {
    const user = userEvent.setup();
    router.params = { id: 'agency-id' };
    vi.spyOn(agenciesApi, 'get').mockResolvedValue({
      id: 'agency-id', name: 'Test Agency', status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      version: 7, updatedBy: null,
    });
    const transition = vi.spyOn(agenciesApi, 'transition').mockResolvedValue({
      id: 'agency-id', name: 'Test Agency', status: 'suspended',
      updatedAt: '2026-02-01T00:00:00.000Z', updatedBy: 'operator-id', version: 8,
    });
    renderAdmin(<AgencyDetail />, [
      PlatformPermission.agencies.read,
      PlatformPermission.agencies.suspend,
    ]);

    await user.click(await screen.findByRole('button', { name: 'Suspend agency' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirm suspend' }));

    await waitFor(() => expect(transition).toHaveBeenCalledWith('agency-id', 'suspend', 7));
  });

  it('requires activation permission and confirms reactivation', async () => {
    const user = userEvent.setup();
    router.params = { id: 'agency-id' };
    vi.spyOn(agenciesApi, 'get').mockResolvedValue({
      id: 'agency-id', name: 'Paused Agency', status: 'suspended',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      version: 2, updatedBy: 'operator-id',
    });
    const transition = vi.spyOn(agenciesApi, 'transition').mockResolvedValue({
      id: 'agency-id', name: 'Paused Agency', status: 'active',
      updatedAt: '2026-02-01T00:00:00.000Z', updatedBy: 'operator-id', version: 3,
    });
    renderAdmin(<AgencyDetail />, [
      PlatformPermission.agencies.read,
      PlatformPermission.agencies.activate,
    ]);

    await user.click(await screen.findByRole('button', { name: 'Activate agency' }));
    await user.click(screen.getByRole('button', { name: 'Confirm activate' }));
    await waitFor(() => expect(transition).toHaveBeenCalledWith('agency-id', 'activate', 2));
  });

  it('starts a support session only when start permission is present', async () => {
    const user = userEvent.setup();
    router.params = { id: 'agency-id' };
    vi.spyOn(agenciesApi, 'get').mockResolvedValue({
      id: 'agency-id', name: 'Support Target', status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1, updatedBy: null,
    });
    const start = vi.spyOn(supportSessionsApi, 'start').mockResolvedValue(sessionFixture);
    renderAdmin(<AgencyDetail />, [
      PlatformPermission.agencies.read,
      PlatformPermission.supportSessions.start,
    ]);

    await user.click(await screen.findByRole('button', { name: 'Start support session' }));
    await user.type(screen.getByLabelText('Justification'), '  Requested investigation  ');
    await user.click(screen.getByRole('button', { name: 'Start read-only session' }));

    await waitFor(() => expect(start).toHaveBeenCalledWith('agency-id', 'Requested investigation'));
    expect(router.push).toHaveBeenCalledWith(`/support-sessions/${sessionFixture.id}`);
    expect(window.sessionStorage.getItem('parocare.admin.activeSupportSessionId')).toBe(sessionFixture.id);
  });
});

describe('support access lifecycle and restoration', () => {
  it('restores an active persisted session after refresh from session storage', async () => {
    authenticated([PlatformPermission.supportSessions.read, PlatformPermission.supportSessions.start]);
    window.sessionStorage.setItem('parocare.admin.activeSupportSessionId', sessionFixture.id);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      success: true,
      data: sessionFixture,
      message: '',
      meta: { timestamp: sessionFixture.createdAt, requestId: 'request-id' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    function Probe() {
      const { activeSession, restoring } = useSupportSession();
      return <p>{restoring ? 'Restoring' : activeSession?.id ?? 'No active session'}</p>;
    }
    const store = createSessionStore();
    store.getState().setSession('platform-access-token', {
      id: 'operator-id', email: 'operator@example.test', name: 'Operator',
      permissions: [PlatformPermission.supportSessions.start, PlatformPermission.supportSessions.read],
    });
    render(<SessionProvider store={store}><SupportSessionProvider><Probe /></SupportSessionProvider></SessionProvider>);

    expect(await screen.findByText(sessionFixture.id)).toBeTruthy();
    expect(fetchMock.mock.calls[0]?.[0]).toContain(`/api/platform/v1/support-sessions/${sessionFixture.id}`);
    const lookupSignal = fetchMock.mock.calls[0]?.[1]?.signal;
    expect(lookupSignal).toBeInstanceOf(AbortSignal);
    expect(lookupSignal?.aborted).toBe(false);
  });

  it.each(['expired', 'ended'] as const)('clears a %s session during restoration', async (status) => {
    authenticated([PlatformPermission.supportSessions.read, PlatformPermission.supportSessions.start]);
    window.sessionStorage.setItem('parocare.admin.activeSupportSessionId', sessionFixture.id);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      success: true,
      data: { ...sessionFixture, status },
      message: '',
      meta: { timestamp: sessionFixture.createdAt, requestId: 'request-id' },
    })));
    function Probe() {
      const { activeSession, restoring } = useSupportSession();
      return <p>{restoring ? 'Restoring' : activeSession?.id ?? 'No active session'}</p>;
    }
    const store = createSessionStore();
    store.getState().setSession('platform-access-token', {
      id: 'operator-id', email: 'operator@example.test', name: 'Operator',
      permissions: [PlatformPermission.supportSessions.start, PlatformPermission.supportSessions.read],
    });
    render(<SessionProvider store={store}><SupportSessionProvider><Probe /></SupportSessionProvider></SessionProvider>);

    expect(await screen.findByText('No active session')).toBeTruthy();
    expect(window.sessionStorage.getItem('parocare.admin.activeSupportSessionId')).toBeNull();
  });

  it('sends the session identifier in a header, never in the agency URL', async () => {
    authenticated([PlatformPermission.supportSessions.read, PlatformPermission.supportSessions.start]);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      success: true,
      data: { name: 'Target Agency', timezone: 'America/Vancouver', opsEmail: null, offerDeadlineMinutes: null, visitToleranceMinutes: 15, timesheetPeriod: 'biweekly', timesheetAnchor: '2026-01-05', version: 1 },
      message: '',
      meta: { timestamp: sessionFixture.createdAt, requestId: 'request-id' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    await supportAgencyApi(sessionFixture.id).settings();

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://localhost:3000/api/v1/agency/settings');
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('x-support-session-id')).toBe(sessionFixture.id);
  });

  it('ends an owned active support session from its details page', async () => {
    const user = userEvent.setup();
    router.params = { id: sessionFixture.id };
    vi.spyOn(supportSessionsApi, 'get').mockResolvedValue(sessionFixture);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      success: true,
      data: {
        name: 'Target Agency', timezone: 'America/Vancouver', opsEmail: null,
        offerDeadlineMinutes: null, visitToleranceMinutes: 15, timesheetPeriod: 'biweekly',
        timesheetAnchor: '2026-01-05', version: 1,
      },
      message: '',
      meta: { timestamp: sessionFixture.createdAt, requestId: 'request-id' },
    })));
    const end = vi.spyOn(supportSessionsApi, 'end').mockResolvedValue({
      ...sessionFixture, status: 'ended', endedAt: '2026-02-01T10:30:00.000Z',
    });
    renderAdmin(<SupportSessionDetail />, [
      PlatformPermission.supportSessions.read,
      PlatformPermission.supportSessions.start,
    ]);

    await user.click(await screen.findByRole('button', { name: 'End support session' }));
    await user.click(screen.getByRole('button', { name: 'End session' }));
    await waitFor(() => expect(end).toHaveBeenCalledWith(sessionFixture.id));
  });
});
