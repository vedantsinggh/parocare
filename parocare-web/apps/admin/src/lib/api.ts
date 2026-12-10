import { createApiClient } from '@parocare/api';
import { createAuthClient } from '@parocare/auth';

import { sessionStore } from './session';

const baseUrl = process.env.NEXT_PUBLIC_ADMIN_API_BASE_URL ?? 'http://localhost:3000';

export const authClient = createAuthClient({
  baseUrl,
  basePath: '/api/platform/v1/auth',
  store: sessionStore,
  refreshTimeoutMs: 5_000,
});

export const api = createApiClient({
  baseUrl,
  getToken: () => sessionStore.getState().token,
  credentials: 'include',
  onUnauthorized: () => authClient.restoreForRequest(),
});
