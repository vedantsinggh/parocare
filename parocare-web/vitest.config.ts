import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Component tests opt into a browser environment with a file comment.
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    environment: 'node',
    include: ['packages/**/src/**/*.test.{ts,tsx}', 'apps/**/src/**/*.test.{ts,tsx}'],
  },
});
