import { CircleAlert, Inbox, LoaderCircle, Lock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from './button';

function State({
  icon: Icon,
  title,
  message,
  action,
  role,
}: {
  icon: LucideIcon;
  title: string;
  message?: string | undefined;
  action?: ReactNode;
  role?: 'alert' | 'status';
}) {
  return (
    <div
      role={role}
      className="flex flex-col items-center gap-2 rounded-lg border bg-card px-6 py-12 text-center"
    >
      <Icon aria-hidden className="size-8 text-muted-foreground" />
      <p className="text-base font-semibold">{title}</p>
      {message ? <p className="max-w-prose text-muted-foreground">{message}</p> : null}
      {action}
    </div>
  );
}

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12">
      <LoaderCircle aria-hidden className="size-5 animate-spin text-muted-foreground" />
      <span className="text-muted-foreground">{label}…</span>
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return <State icon={Inbox} title={title} message={message} action={action} />;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <State
      role="alert"
      icon={CircleAlert}
      title="Something went wrong"
      message={message}
      action={
        onRetry ? (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        ) : null
      }
    />
  );
}

export function NoAccessState({ action }: { action?: ReactNode }) {
  return (
    <State
      icon={Lock}
      title="You don’t have access"
      message="Ask an administrator if you need this page."
      action={action}
    />
  );
}
