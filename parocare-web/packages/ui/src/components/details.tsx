import type { ReactNode } from 'react';

/** Labelled facts about one record. */
export function Details({ items }: { items: ReadonlyArray<[string, ReactNode]> }) {
  return (
    <dl className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1">
          <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
          <dd className="whitespace-pre-wrap break-words">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
