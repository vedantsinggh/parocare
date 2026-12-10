import { createElement, type AnchorHTMLAttributes, type ReactNode } from 'react';

export default function TestLink({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) {
  return createElement('a', { href, ...props }, children);
}
