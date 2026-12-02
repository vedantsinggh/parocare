import type { paths } from '@parocare/api';
import { useSession } from '@parocare/auth';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { auth } from '@/lib/session';

type Url = '/api/v1/agency/settings';
export type Settings = paths[Url]['get']['responses'][200]['content']['application/json']['data'];

const url = '/api/v1/agency/settings';

export function useSettings() {
  const { user } = useSession();
  return useQuery({
    queryKey: ['agency', user?.tenantId, 'settings'],
    queryFn: ({ signal }) => api.get<Settings>(url, { signal }),
    // A background reload must not overwrite what someone is typing.
    refetchOnWindowFocus: false,
  });
}

export function useSaveSettings() {
  const { user } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (settings: Settings) => api.put<Settings>(url, settings),
    // Here, not on the call: the form is rebuilt for the new version and may be gone.
    onSuccess: async (saved) => {
      toast.success('Settings saved');
      client.setQueryData(['agency', user?.tenantId, 'settings'], saved);
      // The header shows the agency name, which comes with the session.
      await auth.restore();
    },
  });
}
