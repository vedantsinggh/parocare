import { expect, test } from '@playwright/test';

import { createPlatformOperator, mailedLink, PASSWORD, signIn, uniqueEmail } from './support';

test('platform operator creates an agency and queues its owner invitation', async ({ page }) => {
  const operator = createPlatformOperator();
  const ownerEmail = uniqueEmail('agency-owner');
  const agencyName = `E2E Admin Agency ${ownerEmail.split('@')[0]}`;

  await page.goto('http://localhost:3002/login');
  await signIn(page, operator.email, PASSWORD);
  await expect(page).toHaveURL(/\/agencies$/);

  await page.getByRole('link', { name: 'Create agency' }).click();
  await page.getByLabel('Agency name').fill(agencyName);
  await page.getByLabel('Owner name').fill('E2E Agency Owner');
  await page.getByLabel('Owner email').fill(ownerEmail);
  await page.getByRole('button', { name: 'Create agency and invite owner' }).click();

  await expect(page).toHaveURL(/\/agencies\/[^/?]+\?created=1$/);
  await expect(page.getByRole('heading', { name: agencyName })).toBeVisible();
  await expect(page.getByText('active', { exact: true })).toBeVisible();
  expect(await mailedLink(ownerEmail)).toContain('http://localhost:3001/');
});
