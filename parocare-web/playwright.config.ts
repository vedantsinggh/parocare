import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

const backend = path.resolve(import.meta.dirname, '../parocare-backend');
const envFile = path.join(backend, '.env');

// Locally the API reuses the backend's .env. Variables already set take precedence.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

// The API writes mail here so tests can follow invitation and reset links.
export const mailDirectory = path.join(tmpdir(), 'parocare-e2e-mail');

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      // Use the installed Chrome locally; CI installs Playwright's Chromium.
      use: { ...devices['Desktop Chrome'], ...(process.env.CI ? {} : { channel: 'chrome' }) },
    },
  ],
  webServer: [
    {
      command: 'npx tsx src/database/migrate-cli.ts && npx tsx src/server.ts',
      cwd: backend,
      url: 'http://localhost:3000/ready',
      env: {
        CORS_ORIGINS: 'http://localhost:3001,http://localhost:3002',
        WEB_APP_URL: 'http://localhost:3001',
        MAIL_OUTBOX_DIR: mailDirectory,
        RATE_LIMIT_MAX: '1000',
        AUTH_RATE_LIMIT_MAX: '1000',
      },
      // A server started by hand would not write mail where the tests look.
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev:web',
      url: 'http://localhost:3001',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'npm run dev:admin',
      url: 'http://localhost:3002',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
