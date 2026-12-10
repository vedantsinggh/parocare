import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const adminRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: adminRoot,
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: [
      { find: 'next/link', replacement: `${adminRoot}/tests/next-link.tsx` },
      { find: 'next/navigation', replacement: `${adminRoot}/tests/next-navigation.ts` },
      { find: '@', replacement: `${adminRoot}/src` },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.tsx'],
    restoreMocks: true,
  },
});
