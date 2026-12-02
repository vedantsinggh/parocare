import { expect, test, type Page } from '@playwright/test';

import { createAgency, mailedLink, PASSWORD, signIn, uniqueEmail, WEB } from './support';

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

test('signs in, returns to the requested page, survives a reload and signs out', async ({
  page,
  context,
}) => {
  const { email, agency } = createAgency();

  await page.goto(`${WEB}/staff`);
  await expect(page).toHaveURL(`${WEB}/login?next=%2Fstaff`);
  await signIn(page, email, 'wrong-password-123');
  await expect(page.getByRole('alert').filter({ hasText: 'incorrect' })).toBeVisible();
  await signIn(page, email);

  await expect(page).toHaveURL(`${WEB}/staff`);
  await expect(page.getByRole('cell', { name: email })).toBeVisible();
  await expect(page.getByText(`Alex Owner · ${agency}`)).toBeVisible();

  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain('eyJ');
  const cookie = (await context.cookies('http://localhost:3000/api/v1/auth/refresh')).find(
    (item) => item.name === 'parocare_refresh',
  );
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });

  await page.reload();
  await expect(page.getByRole('cell', { name: email })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await page.goto(`${WEB}/staff`);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('invites, activates, changes permissions and deactivates', async ({ page, browser }) => {
  const owner = createAgency();
  const email = uniqueEmail('scheduler');
  await page.goto(`${WEB}/staff`);
  await signIn(page, owner.email);

  await page.getByRole('button', { name: 'Invite staff' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill('Jordan Lee');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByRole('button', { name: 'Send invite' }).click();
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('Invited');

  const staff = await (await browser.newContext()).newPage();
  await staff.goto(await mailedLink(email));
  await expect(staff.getByText(`${owner.agency} · ${email}`)).toBeVisible();
  await staff.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await staff.getByLabel('Confirm password').fill(PASSWORD);
  await staff.getByRole('button', { name: 'Activate account' }).click();

  await expect(mainNav(staff).getByRole('link', { name: 'Schedule' })).toBeVisible();
  await expect(mainNav(staff).getByRole('link', { name: 'Staff' })).toHaveCount(0);
  await staff.goto(`${WEB}/staff`);
  await expect(staff.getByText('You don’t have access')).toBeVisible();

  await page.getByRole('link', { name: 'Jordan Lee' }).click();
  const identity = page.getByRole('group', { name: 'Identity' });
  await identity.getByLabel('Accounts: read').check();
  await page.getByRole('button', { name: 'Save permissions' }).click();
  await expect(page.getByText('Permissions saved')).toBeVisible();
  await expect(identity.getByLabel('Accounts: read')).toBeChecked();

  await staff.reload();
  await expect(staff.getByRole('cell', { name: email })).toBeVisible();

  await page.getByRole('button', { name: 'Deactivate' }).click();
  await page.getByRole('button', { name: 'Deactivate account' }).click();
  await expect(page.getByRole('button', { name: 'Reactivate' })).toBeVisible();

  await staff.reload();
  await expect(staff.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await staff.context().close();
});

test('resets a forgotten password', async ({ page }) => {
  const { email } = createAgency();
  await page.goto(`${WEB}/login`);
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  // The sign-in page has an Email field too, so wait for the new page.
  await expect(page.getByRole('heading', { name: 'Reset password' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('a reset link is on its way')).toBeVisible();

  await page.goto(await mailedLink(email));
  await page.getByLabel('New password').fill('a-brand-new-password');
  await page.getByLabel('Confirm password').fill('a-brand-new-password');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password was changed')).toBeVisible();

  await page.getByRole('link', { name: 'Back to sign in' }).click();
  await signIn(page, email, 'a-brand-new-password');
  await expect(page.getByRole('heading', { name: 'Operations home' })).toBeVisible();
});

test('rejects a broken invitation link', async ({ page }) => {
  await page.goto(`${WEB}/accept-invite#token=this-token-does-not-exist-at-all`);

  await expect(page.getByText('This link is no longer valid')).toBeVisible();
});

test('works at phone width without sideways scrolling', async ({ page }) => {
  const { email } = createAgency();
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${WEB}/login`);
  await signIn(page, email);

  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Staff' }).click();
  await expect(page.getByRole('cell', { name: email })).toBeVisible();
  await page.getByRole('link', { name: 'Alex Owner' }).click();
  await expect(page.getByRole('button', { name: 'Save permissions' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
