import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { createAgency, PASSWORD, signIn, WEB } from './support';

const backend = path.resolve(import.meta.dirname, '../../parocare-backend');

test('reviews visits with problems and corrects one, keeping the original', async ({ page }) => {
  test.setTimeout(120_000);
  const owner = createAgency();
  // Sample data has two weeks of history with every kind of problem.
  execFileSync(
    'npx',
    [
      'tsx',
      'src/scripts/seed.ts',
      '--owner',
      owner.email,
      '--emails',
      `{name}-${Date.now()}@e2e.example.com`,
    ],
    {
      cwd: backend,
      env: { ...process.env, SEED_PASSWORD: PASSWORD },
    },
  );
  await page.goto(`${WEB}/login`);
  await signIn(page, owner.email);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Visits' })
    .click();

  const table = page.getByRole('table', { name: 'Visits to review' });
  await expect(table).toBeVisible();
  const unclosed = table.getByRole('row').filter({ hasText: 'No clock-out' }).first();
  await expect(unclosed).toContainText('Needs review');
  await unclosed.getByRole('button', { name: /^Review/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Review visit' });
  await expect(dialog.getByText('No clock-out', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText('Verified', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Corrected', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Save decision' }).click();
  await expect(dialog.getByText('Give a reason')).toBeVisible();
  await dialog.getByLabel('Actual end').fill('23:59');
  await dialog.getByLabel('Reason (required)').fill('Confirmed with the client');
  await dialog.getByRole('button', { name: 'Save decision' }).click();
  await expect(page.getByText('Decision recorded')).toBeVisible();

  await page.getByRole('tab', { name: 'Reviewed' }).click();
  const done = page
    .getByRole('table', { name: 'Reviewed visits' })
    .getByRole('row')
    .filter({ hasText: 'No clock-out' });
  await expect(done.first()).toContainText('Times corrected');
  await done
    .first()
    .getByRole('button', { name: /^Review/ })
    .click();
  const again = page.getByRole('dialog', { name: 'Review visit' });
  // The original evidence is still shown beside the decision.
  await expect(again.getByText('No clock-out', { exact: true }).first()).toBeVisible();
  await expect(again.getByRole('region', { name: 'Earlier decisions' })).toContainText(
    'Confirmed with the client',
  );
});
