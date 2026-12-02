import { createApiClient } from '@parocare/api';

import { API_BASE_URL } from './config';
import { auth, sessionStore } from './session';

export const api = createApiClient({
  baseUrl: API_BASE_URL,
  getToken: () => sessionStore.getState().token,
  onUnauthorized: () => auth.restore(),
});
