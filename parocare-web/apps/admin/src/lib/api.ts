import { createApiClient } from '@parocare/api';

import { sessionStore } from './session';

export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_ADMIN_API_BASE_URL ?? 'http://localhost:3000',
  getToken: () => sessionStore.getState().token,
});
