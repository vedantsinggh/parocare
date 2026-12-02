// @vitest-environment jsdom
import { createSessionStore, SessionProvider } from '@parocare/auth';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { PlatformPermission } from '../catalog';
import { Can } from '../components/can';

afterEach(cleanup);

describe('Can', () => {
  it('reads the session of the app that provides it', () => {
    const admin = createSessionStore();
    createSessionStore().getState().clearSession();
    admin.getState().setSession('token', {
      id: '1',
      email: 'ops@parocare.test',
      name: 'Sam',
      permissions: [PlatformPermission.agencies.read],
    });

    render(
      <SessionProvider store={admin}>
        <Can need={PlatformPermission.agencies.read} fallback={<p>hidden</p>}>
          <p>visible</p>
        </Can>
      </SessionProvider>,
    );

    expect(screen.getByText('visible')).toBeDefined();
  });
});
