import { cva, type VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';

const dot = cva('size-2 rounded-full', {
  variants: {
    tone: {
      neutral: 'bg-muted-foreground',
      info: 'bg-info',
      success: 'bg-success',
      warning: 'bg-warning',
      error: 'bg-destructive',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export type StatusTone = NonNullable<VariantProps<typeof dot>['tone']>;

/** Color is a cue only: the text label always carries the status. */
export function StatusBadge({ tone, children }: { tone?: StatusTone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-0.5 text-xs font-medium">
      <span aria-hidden className={dot({ tone })} />
      {children}
    </span>
  );
}
