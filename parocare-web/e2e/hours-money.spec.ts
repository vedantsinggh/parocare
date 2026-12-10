import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { createAgency, PASSWORD, signIn, WEB } from './support';

const backend = path.resolve(import.meta.dirname, '../../parocare-backend');

/** A calendar date in the agency's zone, `days` from today. */
function day(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  return date.toLocaleDateString('en-CA', { timeZone: 'America/Vancouver' });
}

async function seeded(page: Page) {
  const owner = createAgency();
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
    { cwd: backend, env: { ...process.env, SEED_PASSWORD: PASSWORD } },
  );
  await page.goto(`${WEB}/login`);
  await signIn(page, owner.email);
}

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

test('reports, follows up and resolves an incident', async ({ page }) => {
  test.setTimeout(120_000);
  await seeded(page);
  await nav(page, 'Incidents');
  await expect(page.getByRole('table', { name: 'Open incidents' })).toContainText(
    'Family concern about a late arrival',
  );

  await page.getByRole('button', { name: 'Report incident' }).click();
  const report = page.getByRole('dialog', { name: 'Report an incident' });
  await report.getByLabel('What happened, in a line').fill('Client slipped in the bathroom');
  await report.getByLabel('Severity').selectOption('high');
  await report.getByLabel('Client').selectOption({ label: 'Margaret Chen' });
  await report.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Incident recorded')).toBeVisible();

  await page.getByRole('link', { name: /Client slipped in the bathroom/ }).click();
  await page.getByRole('button', { name: 'Add note or action' }).click();
  const entry = page.getByRole('dialog', { name: 'Add to the timeline' });
  await entry.getByLabel('What was noted or done').fill('Called the family and the doctor');
  await entry.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added to the timeline')).toBeVisible();

  await page.getByRole('button', { name: 'Resolve' }).click();
  const resolve = page.getByRole('dialog', { name: /^Resolve INC-/ });
  await resolve.getByLabel('How it was resolved (required)').fill('Grab bar fitted');
  await resolve.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Incident resolved')).toBeVisible();
  const timeline = page.getByRole('region', { name: 'Timeline' });
  await expect(timeline).toContainText('Called the family and the doctor');
  await expect(timeline).toContainText('Grab bar fitted');
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeVisible();
});

test('agrees a rate and drafts an invoice from decided visits', async ({ page }) => {
  test.setTimeout(120_000);
  await seeded(page);
  await nav(page, 'Billing');
  await page.getByRole('tab', { name: 'Agreements' }).click();
  const margaret = page
    .getByRole('table', { name: 'Billing agreements' })
    .getByRole('row')
    .filter({ hasText: 'Margaret Chen' });
  await expect(margaret).toContainText('No rate yet');
  await margaret.getByRole('button', { name: /^Edit/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit billing agreement' });
  await edit.getByLabel('Rate per hour ($)').fill('36');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(margaret).toContainText('$36.00/h');

  await page.getByRole('tab', { name: 'Invoice drafts' }).click();
  await page.getByRole('button', { name: 'New draft' }).click();
  const create = page.getByRole('dialog', { name: 'New invoice draft' });
  await create.getByLabel('Client').selectOption({ label: 'Margaret Chen' });
  await create.getByLabel('From').fill(day(-28));
  await create.getByLabel('To').fill(day(-1));
  await create.getByRole('button', { name: 'Create draft' }).click();

  await expect(page.getByRole('heading', { name: /^INV-1 · Margaret Chen/ })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Lines, one per visit' })).toContainText('$36.00/h');
  await page.getByRole('button', { name: 'Mark ready' }).click();
  await expect(page.getByText('Ready to send')).toBeVisible();
});

test('shows hours per pay period and blocks submission while visits need a decision', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seeded(page);
  await nav(page, 'Timesheets');
  const periods = page.getByRole('table', { name: 'Pay periods' });
  await expect(periods).toBeVisible();
  // The second row is the last finished period.
  await periods.getByRole('row').nth(2).getByRole('link').click();
  await expect(page.getByRole('table', { name: 'Hours per caregiver' })).toBeVisible();
  const submit = page.getByRole('button', { name: 'Submit period' });
  if (await page.getByText(/still need a decision/).isVisible()) {
    await expect(page.getByRole('alert').filter({ hasText: /still need a decision/ })).toContainText(/before this period can be submitted/);
    await expect(submit).toBeDisabled();
  } else {
    await submit.click();
    await expect(page.getByText('Period submitted')).toBeVisible();
    await page.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Period approved')).toBeVisible();
  }
});
