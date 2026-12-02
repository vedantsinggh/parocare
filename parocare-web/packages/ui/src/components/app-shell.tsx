'use client';

import { Menu, type LucideIcon } from 'lucide-react';
import { useState, type ComponentType, type ReactNode } from 'react';

import { cn } from '../cn';
import { Button } from './button';
import { Drawer } from './dialog';

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** A count of things waiting, such as unread notifications. */
  badge?: number;
};

export type LinkComponent = ComponentType<{
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  'aria-current'?: 'page' | undefined;
}>;

type AppShellProps = {
  product: string;
  items: readonly NavItem[];
  currentPath: string;
  /** The router's link, so this package stays framework independent. */
  link: LinkComponent;
  /** Account controls shown in the header. */
  headerEnd?: ReactNode;
  children: ReactNode;
};

function isCurrent(path: string, href: string): boolean {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}

function Navigation({
  items,
  currentPath,
  link: Link,
  onNavigate,
}: Pick<AppShellProps, 'items' | 'currentPath' | 'link'> & { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-1">
        {items.map(({ href, label, icon: Icon, badge }) => {
          const current = isCurrent(currentPath, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                {...(onNavigate ? { onClick: onNavigate } : {})}
                className={cn(
                  'flex h-10 items-center gap-3 rounded-md px-3 font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                  current && 'bg-muted text-primary-hover',
                )}
              >
                <Icon aria-hidden className="size-5" strokeWidth={1.8} />
                {label}
                {badge ? (
                  <span className="ml-auto rounded-full bg-primary px-2 text-xs text-primary-foreground tabular-nums">
                    {badge}
                    <span className="sr-only"> unread</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ product, headerEnd, children, ...navigation }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:p-2"
      >
        Skip to content
      </a>
      <aside className="hidden w-sidebar shrink-0 flex-col gap-4 border-r bg-card p-4 lg:flex">
        <p className="px-3 text-base font-semibold">{product}</p>
        <Navigation {...navigation} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-3 border-b bg-card px-4 lg:justify-end lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <Drawer
              side="left"
              title={product}
              open={menuOpen}
              onOpenChange={setMenuOpen}
              trigger={
                <Button variant="ghost" size="icon" aria-label="Open menu">
                  <Menu aria-hidden className="size-5" />
                </Button>
              }
            >
              <Navigation {...navigation} onNavigate={() => setMenuOpen(false)} />
            </Drawer>
            <span className="font-semibold">{product}</span>
          </div>
          {headerEnd}
        </header>
        <main id="main" className="flex flex-col gap-6 p-4 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
