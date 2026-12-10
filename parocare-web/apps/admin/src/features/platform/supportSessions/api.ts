import type { ApiClient } from '@parocare/api';
import type { paths } from '@parocare/api';

import { api } from '@/lib/api';

import type { SupportSession, SupportSessionPageQuery } from './types';

type AgencySettingsResponse = paths['/api/v1/agency/settings']['get']['responses'][200]['content']['application/json'];
export type SupportAgencySettings = AgencySettingsResponse['data'];

const base = '/api/platform/v1/support-sessions';

export const supportSessionsApi = {
  list(query: SupportSessionPageQuery = {}) {
    return api.getPage<SupportSession>(base, {
      query: {
        page: query.page,
        limit: query.limit,
        ...(query.agencyId ? { agencyId: query.agencyId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
    });
  },
  get(id: string, signal?: AbortSignal) {
    return api.get<SupportSession>(`${base}/${id}`, signal ? { signal } : undefined);
  },
  start(agencyId: string, justification: string) {
    return api.post<SupportSession>(`/api/platform/v1/agencies/${agencyId}/support-sessions`, {
      justification,
    });
  },
  end(id: string) {
    return api.post<SupportSession>(`${base}/${id}/end`);
  },
};

/** Agency reads carry only the persisted session ID; the platform access token remains in memory. */
export function supportAgencyApi(sessionId: string, client: ApiClient = api) {
  return {
    settings: () =>
      client.get<SupportAgencySettings>('/api/v1/agency/settings', {
        headers: { 'x-support-session-id': sessionId },
      }),
  };
}
