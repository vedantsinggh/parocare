import { expect, test, type Page } from '@playwright/test';

import { createAgency, signIn, WEB } from './support';

const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });

async function addCaregiver(page: Page, name: string) {
  await page.getByRole('button', { name: 'New caregiver' }).click();
  const form = dialog(page, 'New caregiver');
  await form.getByLabel('Full name').fill(name);
  await form.getByLabel('Preferred weekly hours').fill('37.5');
  await form.getByRole('button', { name: 'Add caregiver' }).click();
  await expect(form).toHaveCount(0);
}

test('records a caregiver with engagement, credential, availability and time off', async ({
  page,
}) => {
  const { email } = createAgency();
  await page.goto(`${WEB}/caregivers`);
  await signIn(page, email);

  await page.getByRole('button', { name: 'Credential types' }).click();
  await page.getByRole('button', { name: 'Add credential type' }).click();
  const type = dialog(page, 'Add credential type');
  await type.getByLabel('Credential name').fill('First Aid');
  await type.getByLabel('Required of every caregiver').check();
  await type.getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page, 'Credential types')).toContainText('First Aid · required');
  await page.keyboard.press('Escape');

  await addCaregiver(page, 'Asha Patel');
  const row = page.getByRole('row').filter({ hasText: 'Asha Patel' });
  await expect(row).toContainText('1 required missing');
  await expect(row).toContainText('37.5');
  await page.getByRole('link', { name: 'Asha Patel' }).click();

  await page.getByRole('tab', { name: 'Engagement' }).click();
  await page.getByRole('button', { name: 'Add engagement' }).click();
  const engagement = dialog(page, 'Add engagement');
  await engagement.getByLabel('Starts').fill('2026-01-01');
  await engagement.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Ongoing' })).toBeVisible();

  await page.getByRole('tab', { name: 'Credentials' }).click();
  await page.getByRole('button', { name: 'Add credential' }).click();
  const credential = dialog(page, 'Add credential');
  await credential.getByLabel('Expires').fill('2025-01-01');
  await credential.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Expired' })).toBeVisible();

  await page.getByRole('tab', { name: 'Availability' }).click();
  await page.getByRole('button', { name: 'Add day' }).click();
  await page.getByRole('button', { name: 'Save availability' }).click();
  await expect(page.getByText('Availability saved')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Availability' }).click();
  await expect(page.getByLabel('From 1')).toHaveValue('09:00');

  await page.getByRole('tab', { name: 'Time off' }).click();
  await page.getByRole('button', { name: 'Record time off' }).click();
  const off = dialog(page, 'Record time off');
  await off.getByLabel('First day').fill('2027-02-13');
  await off.getByLabel('Last day').fill('2027-02-13');
  await off.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Pending' })).toBeVisible();

  await page.goto(`${WEB}/caregivers/time-off`);
  await expect(page.getByRole('cell', { name: 'None scheduled' })).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('No time-off requests')).toBeVisible();
});

test('records a client and changes status, keeping history', async ({ page }) => {
  const { email } = createAgency();
  await page.goto(`${WEB}/caregivers`);
  await signIn(page, email);
  await addCaregiver(page, 'Noah Kim');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Clients' })
    .click();

  await page.getByRole('button', { name: 'New client' }).click();
  const form = dialog(page, 'New client');
  await form.getByRole('button', { name: 'Add client' }).click();
  await expect(form.getByText('Enter a name')).toBeVisible();
  await form.getByLabel('Full name').fill('Margaret Chen');
  await form.getByLabel('Starting status').selectOption('active');
  await form.getByRole('button', { name: 'Add client' }).click();
  await page.getByRole('link', { name: 'Margaret Chen' }).click();

  await page.getByRole('tab', { name: 'Contacts' }).click();
  await page.getByRole('button', { name: 'Add contact' }).click();
  const contact = dialog(page, 'Add contact');
  await contact.getByLabel('Name').fill('David Chen');
  await contact.getByLabel('Primary contact').check();
  await contact.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'David Chen (primary)' })).toBeVisible();

  await page.getByRole('tab', { name: 'Locations' }).click();
  await page.getByRole('button', { name: 'Add location' }).click();
  const place = dialog(page, 'Add location');
  await place.getByLabel('Label').fill('Home');
  await place.getByLabel('Street address').fill('1412 Oak Street');
  await place.getByLabel('City').fill('Vancouver');
  await place.getByLabel('Postal code').fill('V6H 1C1');
  await place.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: /1412 Oak Street/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Requirements' }).click();
  await page.getByRole('button', { name: 'Edit requirements' }).click();
  const needs = dialog(page, 'Edit care requirements');
  await needs.getByLabel('Service').fill('Personal care');
  await needs.getByLabel('Noah Kim').check();
  await needs.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('definition').filter({ hasText: 'Noah Kim' })).toBeVisible();

  await page.getByRole('button', { name: 'Change status' }).click();
  const status = dialog(page, 'Change client status');
  await expect(status).toContainText('No future visits are scheduled.');
  await status.getByLabel('New status').selectOption('hospitalized');
  await status.getByLabel('Reason').fill('Admitted to hospital');
  await status.getByRole('button', { name: 'Confirm status' }).click();
  await expect(status).toHaveCount(0);
  await page.getByRole('tab', { name: 'Status history' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Admitted to hospital' })).toContainText(
    'Hospitalized',
  );

  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
