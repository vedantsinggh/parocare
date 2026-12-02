'use client';

import { cva } from 'class-variance-authority';
import { X } from 'lucide-react';
import { Dialog as Primitive } from 'radix-ui';
import type { ReactNode } from 'react';

import { Button } from './button';

const panel = cva(
  'fixed z-50 flex flex-col gap-4 overflow-y-auto bg-card p-6 shadow-xl outline-none',
  {
    variants: {
      placement: {
        center:
          'top-1/2 left-1/2 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg',
        right: 'inset-y-0 right-0 w-full max-w-md border-l',
        left: 'inset-y-0 left-0 w-sidebar border-r',
      },
    },
  },
);

type OverlayProps = {
  title: string;
  description?: string;
  /** The element that opens the overlay. Omit when `open` is controlled. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
};

function Overlay({
  placement,
  title,
  description,
  trigger,
  children,
  ...state
}: OverlayProps & { placement: 'center' | 'right' | 'left' }) {
  return (
    <Primitive.Root {...state}>
      {trigger ? <Primitive.Trigger asChild>{trigger}</Primitive.Trigger> : null}
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-50 bg-foreground/40" />
        <Primitive.Content
          className={panel({ placement })}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <Primitive.Title className="text-lg font-semibold">{title}</Primitive.Title>
              {description ? (
                <Primitive.Description className="text-muted-foreground">
                  {description}
                </Primitive.Description>
              ) : null}
            </div>
            <Primitive.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X aria-hidden className="size-4" />
              </Button>
            </Primitive.Close>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

export function Dialog(props: OverlayProps) {
  return <Overlay placement="center" {...props} />;
}

export function Drawer({ side = 'right', ...props }: OverlayProps & { side?: 'right' | 'left' }) {
  return <Overlay placement={side} {...props} />;
}
