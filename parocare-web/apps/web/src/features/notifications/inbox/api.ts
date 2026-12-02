import type { paths } from '@parocare/api';
import { useSession } from '@parocare/auth';
import { Permission } from '@parocare/permissions';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

type Data<T> = T extends { content: { 'application/json': { data: infer D } } } ? D : never;
type Base = '/api/v1/notifications';

export type Notification = Data<paths[Base]['get']['responses'][200]>[number];
export type FollowUp = Data<paths[`${Base}/follow-ups`]['get']['responses'][200]>[number];

const base = '/api/v1/notifications';
const POLL_MS = 30_000;

/** Keys start with the person, so one session never reads another's cache. */
function useKey() {
  const { user } = useSession();
  return ['notifications', user?.id] as const;
}

export function useUnreadCount() {
  const key = useKey();
  const { permissions } = useSession();
  return useQuery({
    queryKey: [...key, 'unread'],
    queryFn: ({ signal }) => api.get<{ unread: number }>(`${base}/unread-count`, { signal }),
    enabled: permissions.includes(Permission.notifications.inbox.read),
    refetchInterval: POLL_MS,
  });
}

export function useInbox(page: number, pageSize: number) {
  const key = useKey();
  return useQuery({
    queryKey: [...key, 'inbox', page],
    queryFn: ({ signal }) => api.getPage<Notification>(base, { signal, query: { page, pageSize } }),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
  });
}

export function useFollowUps(page: number, pageSize: number) {
  const key = useKey();
  return useQuery({
    queryKey: [...key, 'followUps', page],
    queryFn: ({ signal }) =>
      api.getPage<FollowUp>(`${base}/follow-ups`, { signal, query: { page, pageSize } }),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
  });
}

function useRefreshing<Input>(change: (input: Input) => Promise<unknown>) {
  const key = useKey();
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}

export function useMarkRead() {
  return useRefreshing((id: string | 'all') =>
    api.post(id === 'all' ? `${base}/read-all` : `${base}/${id}/read`),
  );
}

export function useFollowUpAction() {
  return useRefreshing(({ id, action }: { id: string; action: 'retry' | 'resolve' }) =>
    api.post(`${base}/follow-ups/${id}/${action}`, action === 'resolve' ? {} : undefined),
  );
}
