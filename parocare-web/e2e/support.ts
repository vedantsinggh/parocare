import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, type Page } from '@playwright/test';

import { mailDirectory } from '../playwright.config';

const backend = path.resolve(import.meta.dirname, '../../parocare-backend');

export const PASSWORD = 'correct-horse-battery';
export const WEB = 'http://localhost:3001';

export function uniqueEmail(label: string): string {
  return `${label}-${randomUUID()}@example.com`;
}

/** A fresh agency per test, so tests never see each other's rows. */
export function createAgency(): { email: string; agency: string } {
  const email = uniqueEmail('owner');
  const agency = `E2E ${randomUUID().slice(0, 8)}`;
  execFileSync(
    'npx',
    [
      'tsx',
      'src/scripts/provision.ts',
      'agency',
      '--name',
      agency,
      '--email',
      email,
      '--owner',
      'Alex Owner',
    ],
    { cwd: backend, env: { ...process.env, OWNER_PASSWORD: PASSWORD } },
  );
  return { email, agency };
}

export function createPlatformOperator(): { email: string } {
  const email = uniqueEmail('platform-operator');
  execFileSync(
    'npx',
    [
      'tsx',
      'src/scripts/provision.ts',
      'operator',
      '--email',
      email,
      '--name',
      'Support Operator',
    ],
    { cwd: backend, env: { ...process.env, OPERATOR_PASSWORD: PASSWORD } },
  );
  return { email };
}

export function createActiveAgency(): { email: string; agency: string } {
  const email = uniqueEmail('active-owner');
  const agency = `E2E ${randomUUID().slice(0, 8)}`;
  execFileSync(
    'npx',
    [
      'tsx',
      'src/scripts/provision.ts',
      'agency',
      '--name',
      agency,
      '--email',
      email,
      '--owner',
      'Alex Owner',
    ],
    { cwd: backend, env: { ...process.env, OWNER_PASSWORD: PASSWORD } },
  );
  return { email, agency };
}

/** Waits for the newest message to an address and returns its link. */
export async function mailedLink(address: string): Promise<string> {
  let link = '';
  await expect
    .poll(
      async () => {
        const files = await readdir(mailDirectory).catch(() => []);
        for (const file of files) {
          const mail = JSON.parse(await readFile(path.join(mailDirectory, file), 'utf8')) as {
            to: string;
            text: string;
          };
          if (mail.to === address) {
            link = mail.text.match(/http\S+#token=[\w-]+/)?.[0] ?? '';
          }
        }
        return link;
      },
      { timeout: 15_000 },
    )
    .not.toBe('');
  return link;
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
