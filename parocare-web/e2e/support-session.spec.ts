import { expect, test } from '@playwright/test';

import { createActiveAgency, createAgency, createPlatformOperator, PASSWORD, signIn } from './support';

test('operator enters a suspended agency read-only and termination clears its context', async ({ page }) => {
  const agency = createAgency();
  const normalAgency = createActiveAgency();
  const operator = createPlatformOperator();

  await page.goto('http://localhost:3002/login');
  await signIn(page, operator.email, PASSWORD);
  await expect(page).toHaveURL(/\/agencies$/);
  await page.getByLabel('Search agencies').fill(agency.agency);
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('link', { name: agency.agency }).click();

  await page.getByRole('button', { name: 'Suspend agency' }).click();
  await page.getByRole('button', { name: 'Confirm suspend' }).click();
  await expect(page.getByText('suspended', { exact: true })).toBeVisible();

  const normalTab = await page.context().newPage();
  await normalTab.goto('http://localhost:3001/login');
  await signIn(normalTab, normalAgency.email, PASSWORD);
  await expect(normalTab).toHaveURL('http://localhost:3001/');
  await expect(normalTab.getByRole('complementary', { name: 'Platform support session' })).toHaveCount(0);
  await normalTab.goto('http://localhost:3001/settings');
  await expect(normalTab.getByRole('button', { name: 'Save changes' })).toBeEnabled();

  await page.getByRole('button', { name: 'Start support session' }).click();
  await page.getByLabel('Justification').fill('Investigate the agency scheduling issue');
  await page.getByRole('button', { name: 'Start read-only session' }).click();
  await expect(page.getByRole('heading', { name: 'Support session' })).toBeVisible();

  const supportTabPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open agency read-only view' }).click();
  const supportTab = await supportTabPromise;
  await expect(supportTab.getByText('PLATFORM SUPPORT · READ-ONLY')).toBeVisible();
  await expect(supportTab.getByText(`Agency: ${agency.agency}`)).toBeVisible();
  expect(supportTab.url()).not.toContain('support-session');

  await supportTab.goto('http://localhost:3001/settings');
  await expect(supportTab.getByLabel('Agency display name')).toBeDisabled();
  await expect(supportTab.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expect(supportTab.getByText('PLATFORM SUPPORT · READ-ONLY')).toBeVisible();

  await supportTab.goto('http://localhost:3001/schedule');
  await expect(supportTab.getByRole('button', { name: 'New visit' })).toHaveCount(0);
  await expect(supportTab.getByText('PLATFORM SUPPORT · READ-ONLY')).toBeVisible();

  await supportTab.goto('http://localhost:3001/settings');
  await expect(supportTab.getByText('PLATFORM SUPPORT · READ-ONLY')).toBeVisible();

  await supportTab.reload();
  await expect(supportTab.getByText('PLATFORM SUPPORT · READ-ONLY')).toBeVisible();
  await expect(supportTab.getByLabel('Agency display name')).toBeDisabled();

  await page.getByRole('button', { name: 'End support session' }).click();
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(supportTab.getByRole('heading', { name: 'Support session ended' })).toBeVisible();
  await expect(supportTab.getByText(agency.agency, { exact: true })).toHaveCount(0);
  await expect(normalTab.getByRole('button', { name: 'Save changes' })).toBeEnabled();
});
