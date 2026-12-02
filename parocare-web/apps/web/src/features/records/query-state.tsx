import { ApiError } from '@parocare/api';
import { ErrorState, LoadingState, NoAccessState } from '@parocare/ui';
import type { ReactNode } from 'react';

type Query<T> = {
  data: T | undefined;
  error: Error | null;
  refetch: () => unknown;
};

/** The loading, no-access and error states every loaded view needs. */
export function Loaded<T>({
  query,
  children,
}: {
  query: Query<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) {
    return children(query.data);
  }
  if (query.error) {
    return query.error instanceof ApiError && query.error.status === 403 ? (
      <NoAccessState />
    ) : (
      <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
    );
  }
  return <LoadingState />;
}
