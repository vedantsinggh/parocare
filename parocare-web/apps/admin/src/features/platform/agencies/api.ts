import { api } from '@/lib/api';
import type { paths } from '@parocare/api';

type JsonResponse<T> = T extends { content: { 'application/json': infer Json } } ? Json : never;
type AgencyListOperation = paths['/api/platform/v1/agencies']['get'];
type AgencyListResponse = JsonResponse<AgencyListOperation['responses'][200]>;

export type Agency = AgencyListResponse['data'][number];
export type AgencyStatus = Agency['status'];
export type AgencyDetail = JsonResponse<
  paths['/api/platform/v1/agencies/{id}']['get']['responses'][200]
>['data'];
export type CreateAgencyResult = JsonResponse<
  paths['/api/platform/v1/agencies']['post']['responses'][201]
>['data'];
export type AgencyLifecycleResult = JsonResponse<
  paths['/api/platform/v1/agencies/{id}/suspend']['post']['responses'][200]
>['data'];

export type AgencyListQuery = {
  page: number;
  limit: number;
  search?: string;
  status?: AgencyStatus;
};

export const agenciesApi = {
  list(query: AgencyListQuery) {
    return api.getPage<Agency>('/api/platform/v1/agencies', {
      query: {
        page: query.page,
        limit: query.limit,
        ...(query.search ? { search: query.search } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
    });
  },
  get(id: string) {
    return api.get<AgencyDetail>(`/api/platform/v1/agencies/${id}`);
  },
  create(input: { agencyName: string; ownerName: string; ownerEmail: string }) {
    return api.post<CreateAgencyResult>('/api/platform/v1/agencies', input);
  },
  transition(id: string, action: 'activate' | 'suspend', expectedVersion: number) {
    return api.post<AgencyLifecycleResult>(
      `/api/platform/v1/agencies/${id}/${action}`,
      { expectedVersion },
    );
  },
};
