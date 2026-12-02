'use client';

import type { ReactNode } from 'react';

import { useCan, useCanAll, useCanAny } from '../hooks/use-can';

type CanProps = {
  children: ReactNode;
  fallback?: ReactNode;
} & (
  | { need: string; needAny?: never; needAll?: never }
  | { need?: never; needAny: readonly string[]; needAll?: never }
  | { need?: never; needAny?: never; needAll: readonly string[] }
);

export function Can({ children, fallback = null, need, needAny, needAll }: CanProps) {
  const canOne = useCan(need ?? '');
  const canAny = useCanAny(needAny ?? []);
  const canAll = useCanAll(needAll ?? []);

  let allowed = false;
  if (need !== undefined) {
    allowed = canOne;
  } else if (needAny !== undefined) {
    allowed = canAny;
  } else if (needAll !== undefined) {
    allowed = canAll;
  }

  return allowed ? children : fallback;
}
