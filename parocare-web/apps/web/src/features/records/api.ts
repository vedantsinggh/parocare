import type { paths } from '@parocare/api';
import { useSession } from '@parocare/auth';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

/** The data a route answers with, taken from the generated API types. */
export type Data<P extends keyof paths, M extends 'get' | 'post' = 'get'> = paths[P][M] extends {
  responses: { 200: { content: { 'application/json': { data: infer D } } } };
}
  ? D
  : never;

export const API = '/api/v1';

/** Keys start with the agency, so one session never reads another's cache. */
function useRoot() {
  const { user } = useSession();
  return ['records', user?.tenantId] as const;
}

export function useRecord<T>(path: string, enabled = true) {
  const root = useRoot();
  return useQuery({
    queryKey: [...root, path],
    queryFn: ({ signal }) => api.get<T>(`${API}${path}`, { signal }),
    enabled,
  });
}

export function useRecordPage<T>(
  path: string,
  query: Record<string, string | number>,
  enabled = true,
) {
  const root = useRoot();
  return useQuery({
    queryKey: [...root, path, query],
    queryFn: ({ signal }) => api.getPage<T>(`${API}${path}`, { signal, query }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export type Write = {
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  /** Lets a create be retried without happening twice. */
  idempotencyKey?: string;
};

/** Writes, then reloads whatever is on screen, since one record shows up in many lists. */
export function useWrite() {
  const root = useRoot();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ method, path, body, idempotencyKey }: Write) =>
      api.request<unknown>(`${API}${path}`, {
        method,
        body,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      }),
    onSettled: () => client.invalidateQueries({ queryKey: root }),
  });
}
