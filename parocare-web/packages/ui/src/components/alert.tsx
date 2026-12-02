import { CircleAlert, CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';

/** A message about the form or page it sits in. */
export function Alert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success';
  children: ReactNode;
}) {
  const Icon = tone === 'error' ? CircleAlert : CircleCheck;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="flex items-start gap-2 rounded-md border border-border-strong bg-card p-3"
    >
      <Icon
        aria-hidden
        className={`size-4 shrink-0 ${tone === 'error' ? 'text-destructive' : 'text-success'}`}
      />
      <p>{children}</p>
    </div>
  );
}
