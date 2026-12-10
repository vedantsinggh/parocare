import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { createAgency, mailedLink, PASSWORD, signIn, uniqueEmail, WEB } from './support';

const backend = path.resolve(import.meta.dirname, '../../parocare-backend');

async function seedOwner(page: Page) {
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
  return owner;
}

async function createDashboardOnlyUser(page: Page, browser: Browser) {
  const owner = createAgency();
  const email = uniqueEmail('report-viewer');
  await page.goto(`${WEB}/staff`);
  await signIn(page, owner.email);

  await page.getByRole('button', { name: 'Invite staff' }).click();
  const invite = page.getByRole('dialog');
  await invite.getByLabel('Full name').fill('Jordan Lee');
  await invite.getByLabel('Email').fill(email);
  await invite.getByLabel('Role').selectOption('caregiver');
  await invite.getByRole('button', { name: 'Send invite' }).click();

  const context = await browser.newContext();
  const staff = await context.newPage();
  await staff.goto(await mailedLink(email));
  await staff.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await staff.getByLabel('Confirm password').fill(PASSWORD);
  await staff.getByRole('button', { name: 'Activate account' }).click();
  await expect(staff.getByRole('navigation', { name: 'Main' })).toBeVisible();

  await page.getByRole('link', { name: 'Jordan Lee' }).click();
  await page.getByRole('group', { name: 'Reporting' }).getByLabel('Dashboard: read').check();
  await page.getByRole('button', { name: 'Save permissions' }).click();
  await expect(page.getByText('Permissions saved')).toBeVisible();
  await staff.reload();
  return { staff, context };
}

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

test('an authorized agency user can open the reporting dashboard', async ({ page }) => {
  const owner = createAgency();
  await page.goto(`${WEB}/login`);
  await signIn(page, owner.email);
  await expect(page.getByRole('heading', { name: 'Operations home' })).toBeVisible();
  await expect(page.getByText('Visits requiring verification')).toBeVisible();
});

test('an authorized agency user can open a report and see its rows', async ({ page }) => {
  test.setTimeout(120_000);
  await seedOwner(page);
  let continuityRequests = 0;
  await page.route('**/api/v1/reporting/reports/continuity**', async (route) => {
    continuityRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          items: [{
            clientId: 'client-1',
            clientName: 'Continuity test client',
            completedVisits: 3,
            assignedCompletedVisits: 2,
            maxCaregiverVisits: 2,
            continuityRate: 66.7,
          }],
          pagination: { page: 1, pageSize: 25, totalItems: 1 },
          methodology: 'most_frequent_caregiver',
          version: 'v1',
        },
        message: 'Report loaded',
        meta: { timestamp: new Date().toISOString(), requestId: 'continuity-e2e' },
      }),
    });
  });
  await mainNav(page).getByRole('link', { name: 'Reports' }).click();
  await page.getByRole('tab', { name: 'Visit counts' }).click();
  const table = page.getByRole('table', { name: 'visit-counts' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('row').nth(1)).toBeVisible();
  await page.getByRole('tab', { name: 'Continuity' }).click();
  await expect(page.getByText('Provisional methodology: most_frequent_caregiver v1')).toBeVisible();
  await expect(page.getByRole('table', { name: 'continuity' })).toContainText('Continuity test client');
  expect(continuityRequests).toBe(1);
});

test('report pagination loads a distinct next page', async ({ page }) => {
  const owner = createAgency();
  await page.goto(`${WEB}/login`);
  await signIn(page, owner.email);
  const pageResponses: number[] = [];
  await page.route('**/api/v1/reporting/reports/visit-counts**', async (route) => {
    const requestUrl = new URL(route.request().url());
    const requestedPage = Number(requestUrl.searchParams.get('page') ?? '1');
    pageResponses.push(requestedPage);
    const data = requestedPage === 1
      ? Array.from({ length: 25 }, (_, index) => ({
          status: `first-page-${index + 1}`,
          date: null,
          count: index + 1,
        }))
      : [{ status: 'second-page-only', date: null, count: 99 }];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data,
        message: 'Report loaded',
        pagination: { page: requestedPage, pageSize: 25, totalItems: 26 },
        meta: { timestamp: new Date().toISOString(), requestId: 'report-e2e' },
      }),
    });
  });

  await mainNav(page).getByRole('link', { name: 'Reports' }).click();
  const table = page.getByRole('table', { name: 'visit-counts' });
  await expect(table.getByRole('cell', { name: 'first-page-1', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Pagination' }).getByRole('button', { name: 'Next' }).click();
  await expect(table.getByRole('cell', { name: 'second-page-only', exact: true })).toBeVisible();
  await expect(table.getByRole('cell', { name: 'first-page-1', exact: true })).toHaveCount(0);
  expect(pageResponses).toEqual([1, 2]);
});

test('a report tab is hidden when its source permission is missing', async ({ page, browser }) => {
  const { staff, context } = await createDashboardOnlyUser(page, browser);
  try {
    await staff.goto(`${WEB}/reports`);
    await expect(staff.getByText('No reports available')).toBeVisible();
    await expect(staff.getByRole('tab', { name: 'Visit counts' })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the reports page explains when the user has no reporting permission', async ({ page, browser }) => {
  const owner = createAgency();
  const email = uniqueEmail('no-report-access');
  await page.goto(`${WEB}/staff`);
  await signIn(page, owner.email);
  await page.getByRole('button', { name: 'Invite staff' }).click();
  const invite = page.getByRole('dialog');
  await invite.getByLabel('Full name').fill('Jordan Lee');
  await invite.getByLabel('Email').fill(email);
  await invite.getByLabel('Role').selectOption('caregiver');
  await invite.getByRole('button', { name: 'Send invite' }).click();

  const context = await browser.newContext();
  const staff = await context.newPage();
  try {
    await staff.goto(await mailedLink(email));
    await staff.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await staff.getByLabel('Confirm password').fill(PASSWORD);
    await staff.getByRole('button', { name: 'Activate account' }).click();
    await expect(staff.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await staff.goto(`${WEB}/reports`);
    await expect(staff.getByText('No report access')).toBeVisible();
  } finally {
    await context.close();
  }
});
