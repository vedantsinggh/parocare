import { createAuthClient, createSessionStore } from '@parocare/auth';

import { API_BASE_URL } from './config';

export const sessionStore = createSessionStore();

export const auth = createAuthClient({
  baseUrl: API_BASE_URL,
  basePath: '/api/v1/auth',
  store: sessionStore,
});
