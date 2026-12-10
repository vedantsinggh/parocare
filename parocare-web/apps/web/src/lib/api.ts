import { createApiClient } from '@parocare/api';

import { API_BASE_URL } from './config';
import { auth, sessionStore } from './session';
import { getSupportSessionHeaders, requestSupportTokenRefresh } from '@/features/support/access-state';

export const api = createApiClient({
  baseUrl: API_BASE_URL,
  getToken: () => sessionStore.getState().token,
  getHeaders: getSupportSessionHeaders,
  onUnauthorized: () =>
    getSupportSessionHeaders()['x-support-session-id']
      ? requestSupportTokenRefresh()
      : auth.restoreForRequest(),
});
