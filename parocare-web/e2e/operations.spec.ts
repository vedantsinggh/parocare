import { expect, test, type Browser, type Page } from '@playwright/test';

import { createAgency, mailedLink, PASSWORD, signIn, uniqueEmail, WEB } from './support';

const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const nav = (page: Page, name: string | RegExp) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

async function addCaregiver(
  page: Page,
  name: string,
  type: 'employee' | 'contractor',
): Promise<string> {
  const email = uniqueEmail(name.toLowerCase());
  await nav(page, 'Caregivers').click();
  await page.getByRole('button', { name: 'New caregiver' }).click();
  const form = dialog(page, 'New caregiver');
  await form.getByLabel('Full name').fill(name);
  await form.getByLabel('Email').fill(email);
  await form.getByRole('button', { name: 'Add caregiver' }).click();
  await page.getByRole('link', { name }).click();
  await page.getByRole('tab', { name: 'Engagement' }).click();
  await page.getByRole('button', { name: 'Add engagement' }).click();
  const engagement = dialog(page, 'Add engagement');
  await engagement.getByLabel('Type').selectOption(type);
  await engagement.getByLabel('Starts').fill('2026-01-01');
  await engagement.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Ongoing' })).toBeVisible();
  return email;
}

/** Invites from the open caregiver page and signs them in on a phone. */
async function signInCaregiver(page: Page, browser: Browser, email: string): Promise<Page> {
  await page.getByRole('tab', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Invite to sign in' }).click();
  await expect(page.getByText(`${email} · invited`)).toBeVisible();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const phone = await context.newPage();
  await phone.goto(await mailedLink(email));
  await phone.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await phone.getByLabel('Confirm password').fill(PASSWORD);
  await phone.getByRole('button', { name: 'Activate account' }).click();
  await expect(phone.getByRole('heading', { name: 'My schedule' })).toBeVisible();
  return phone;
}

async function addClient(page: Page, name: string) {
  await nav(page, 'Clients').click();
  await page.getByRole('button', { name: 'New client' }).click();
  const form = dialog(page, 'New client');
  await form.getByLabel('Full name').fill(name);
  await form.getByLabel('Starting status').selectOption('active');
  await form.getByRole('button', { name: 'Add client' }).click();
  await page.getByRole('link', { name }).click();
  await page.getByRole('tab', { name: 'Locations' }).click();
  await page.getByRole('button', { name: 'Add location' }).click();
  const place = dialog(page, 'Add location');
  await place.getByLabel('Label').fill('Home');
  await place.getByLabel('Street address').fill('1412 Oak Street');
  await place.getByLabel('City').fill('Vancouver');
  await place.getByLabel('Postal code').fill('V6H 1C1');
  await place.getByLabel('Access instructions').fill('Key under mat');
  await place.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: /1412 Oak Street/ })).toBeVisible();
}

async function openSchedule(page: Page) {
  await nav(page, 'Schedule').click();
  await expect(page.getByRole('heading', { name: 'Weekly schedule' })).toBeVisible();
}

const block = (page: Page, text: RegExp) => page.getByRole('button', { name: text });

async function fillVisit(page: Page, client: string, caregiver: string | RegExp | null) {
  await page.getByRole('button', { name: 'New visit' }).click();
  const form = dialog(page, 'New visit');
  await form.getByLabel('Client', { exact: true }).selectOption({ label: client });
  await expect(form.getByLabel('Service location')).toContainText('1412 Oak Street');
  if (caregiver) {
    const option = await form.getByRole('option', { name: caregiver }).getAttribute('value');
    await form.getByLabel('Caregiver', { exact: true }).selectOption(option);
  }
  return form;
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

test('schedules a visit, publishes it, and the caregiver works it on a phone', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const { email } = createAgency();
  await page.goto(`${WEB}/caregivers`);
  await signIn(page, email);
  const asha = await addCaregiver(page, 'Asha', 'employee');
  const phone = await signInCaregiver(page, browser, asha);
  await addClient(page, 'Margaret Chen');
  await openSchedule(page);

  const form = await fillVisit(page, 'Margaret Chen', /^Asha/);
  // All day, so the clock can be pressed whenever the test runs.
  await form.getByLabel('Start time').fill('00:00');
  await form.getByLabel('End time').fill('00:00');
  await form.getByRole('button', { name: 'Create visit' }).click();
  // No availability is recorded, so it asks first.
  await expect(form.getByText('No availability is recorded')).toBeVisible();
  await form.getByRole('button', { name: 'Save anyway' }).click();
  await expect(block(page, /Asha.*Assigned · Draft/)).toBeVisible();

  await phone.reload();
  await expect(phone.getByText('No visits in these two weeks')).toBeVisible();

  await page.getByRole('button', { name: 'Publish week' }).click();
  const publish = dialog(page, 'Publish week');
  await expect(publish).toContainText('1 assigned visit ready');
  await publish.getByRole('button', { name: 'Publish and notify' }).click();
  await expect(page.getByText('Week published')).toBeVisible();

  await phone.reload();
  await phone.getByRole('link', { name: /Margaret Chen/ }).click();
  await expect(phone.getByText('Key under mat')).toBeVisible();
  await noSidewaysScroll(phone);
  await phone.getByRole('button', { name: 'Clock in' }).click();
  await expect(phone.getByText(/^Clocked in: \d{4}-\d\d-\d\d \d\d:\d\d$/)).toBeVisible();
  await phone.getByRole('button', { name: 'Add note' }).click();
  await dialog(phone, 'Add note').getByLabel('Note').fill('Arrived, all well');
  await dialog(phone, 'Add note').getByRole('button', { name: 'Save' }).click();
  await phone.getByRole('button', { name: 'Clock out' }).click();
  await expect(phone.getByText('Completed')).toBeVisible();
  await expect(phone.getByText('Key under mat')).toHaveCount(0);

  await page.reload();
  await block(page, /Asha.*Started or done/).click();
  const drawer = dialog(page, 'Visit details');
  await expect(drawer).toContainText('Arrived, all well');
  await expect(drawer).toContainText('0 min');
  await expect(drawer.getByRole('button', { name: 'Edit visit' })).toHaveCount(0);

  // An office page is closed to them, whatever they type.
  await phone.goto(`${WEB}/schedule`);
  await expect(phone.getByText('You don’t have access')).toBeVisible();
  await phone.context().close();
});

test('repeats weekly, edits one and all, and cancels the rest', async ({ page }) => {
  test.setTimeout(60_000);
  const { email } = createAgency();
  await page.goto(`${WEB}/clients`);
  await signIn(page, email);
  await addClient(page, 'James Wong');
  await openSchedule(page);
  await page.getByRole('button', { name: 'Next week' }).click();

  const form = await fillVisit(page, 'James Wong', null);
  await form.getByLabel('Repeat every week').check();
  await form.getByRole('button', { name: 'Create series' }).click();
  await expect(form.getByText('Choose the days it repeats on')).toBeVisible();
  for (const day of ['Mon', 'Wed', 'Fri']) {
    await form.getByLabel(day).check();
  }
  await form.getByRole('button', { name: 'Create series' }).click();
  await expect(page.getByText('Series created')).toBeVisible();
  await expect(block(page, /09:00–11:00.*Open/)).toHaveCount(3);

  await block(page, /09:00–11:00/)
    .first()
    .click();
  await dialog(page, 'Visit details').getByRole('button', { name: 'Edit visit' }).click();
  let edit = dialog(page, 'Edit visit');
  await edit.getByLabel('Start time').fill('08:00');
  await edit.getByRole('button', { name: 'Save visit' }).click();
  await expect(block(page, /08:00–11:00/)).toHaveCount(1);

  await block(page, /09:00–11:00/)
    .first()
    .click();
  await dialog(page, 'Visit details').getByRole('button', { name: 'Edit visit' }).click();
  edit = dialog(page, 'Edit visit');
  await edit.getByLabel('End time').fill('12:00');
  await edit.getByLabel('Apply changes to').selectOption('all');
  await edit.getByRole('button', { name: 'Save visit' }).click();
  await expect(block(page, /09:00–12:00/)).toHaveCount(2);
  await expect(block(page, /08:00–11:00/)).toHaveCount(1);

  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(block(page, /09:00–12:00/)).toHaveCount(3);
  await block(page, /09:00–12:00/)
    .nth(1)
    .click();
  await dialog(page, 'Visit details').getByRole('button', { name: 'Cancel visit' }).click();
  const cancel = dialog(page, 'Cancel visit');
  await cancel.getByLabel('Reason').fill('Moved away');
  await cancel.getByLabel('Cancel', { exact: true }).selectOption('future');
  await cancel.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Visit cancelled')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(block(page, /09:00–12:00.*Cancelled/)).toHaveCount(2);

  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(block(page, /Cancelled/)).toHaveCount(0);
  await expect(block(page, /–1[12]:00/)).toHaveCount(3);
});

test('blocks an expired credential and records an override', async ({ page }) => {
  test.setTimeout(60_000);
  const { email } = createAgency();
  await page.goto(`${WEB}/caregivers`);
  await signIn(page, email);
  await page.getByRole('button', { name: 'Credential types' }).click();
  await page.getByRole('button', { name: 'Add credential type' }).click();
  const type = dialog(page, 'Add credential type');
  await type.getByLabel('Credential name').fill('First Aid');
  await type.getByLabel('Required of every caregiver').check();
  await type.getByRole('button', { name: 'Save' }).click();
  await expect(type).toHaveCount(0);
  await page.keyboard.press('Escape');
  await addCaregiver(page, 'Asha', 'employee');
  await addClient(page, 'Margaret Chen');
  await openSchedule(page);
  await page.getByRole('button', { name: 'Next week' }).click();

  const form = await fillVisit(page, 'Margaret Chen', /^Asha/);
  await form.getByRole('button', { name: 'Create visit' }).click();
  await expect(form.getByText('Assignment blocked')).toBeVisible();
  await expect(form).toContainText('First Aid is required and not recorded');
  const override = form.getByRole('button', { name: 'Override and save' });
  await expect(override).toBeDisabled();
  await form.getByLabel('Override reason').fill('Course booked for Friday');
  await override.click();
  await block(page, /Asha.*Assigned/).click();
  await expect(dialog(page, 'Visit details')).toContainText('Course booked for Friday');
});

test('covers a call-off through a contractor’s offer', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { email } = createAgency();
  await page.goto(`${WEB}/caregivers`);
  await signIn(page, email);
  await addCaregiver(page, 'Asha', 'employee');
  const priya = await addCaregiver(page, 'Priya', 'contractor');
  const phone = await signInCaregiver(page, browser, priya);
  await addClient(page, 'Margaret Chen');
  await openSchedule(page);
  await page.getByRole('button', { name: 'Next week' }).click();

  let form = await fillVisit(page, 'Margaret Chen', /^Priya/);
  await form.getByRole('button', { name: 'Create visit' }).click();
  await expect(form).toContainText('send an offer from Coverage');
  await form.getByRole('button', { name: 'Cancel' }).click();
  form = await fillVisit(page, 'Margaret Chen', /^Asha/);
  await form.getByRole('button', { name: 'Create visit' }).click();
  await form.getByRole('button', { name: 'Save anyway' }).click();

  await block(page, /Asha/).click();
  await dialog(page, 'Visit details').getByRole('button', { name: 'Record call-off' }).click();
  const callOff = dialog(page, 'Record call-off');
  await callOff.getByLabel('Reason').fill('Sick');
  await callOff.getByRole('button', { name: 'Record call-off' }).click();
  await expect(page.getByText('Call-off recorded')).toBeVisible();

  await page.keyboard.press('Escape');
  await nav(page, 'Coverage').click();
  await expect(page.getByRole('row').filter({ hasText: 'Call-off: Sick' })).toContainText(
    'Uncovered',
  );
  await page.getByRole('link', { name: /Margaret Chen/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Called off this visit' })).toHaveCount(
    2,
  );
  await page.getByRole('button', { name: 'Send offer to Priya' }).click();
  const offer = dialog(page, 'Offer to Priya');
  await offer.getByRole('button', { name: 'Send offer' }).click();
  // The deadline is the agency's to choose, so it starts blank.
  await expect(offer.getByText('Enter the hours to answer')).toBeVisible();
  await offer.getByLabel('Hours to answer').fill('4');
  await offer.getByRole('button', { name: 'Send offer' }).click();
  await expect(page.getByText('Answer by')).toBeVisible();

  await phone.goto(`${WEB}/my/offers`);
  await expect(phone.getByText('Vancouver')).toBeVisible();
  await expect(phone.getByText('Margaret')).toHaveCount(0);
  await noSidewaysScroll(phone);
  await phone.getByRole('button', { name: 'Accept' }).click();
  await expect(phone.getByText('Accepted, not confirmed yet')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Confirm Priya' }).click();
  await expect(page.getByText('Covered by Priya')).toBeVisible();
  await phone.reload();
  await expect(phone.getByText('Confirmed, on your schedule')).toBeVisible();
  await nav(page, 'Coverage').click();
  await expect(page.getByText('Everything is covered')).toBeVisible();

  await phone.goto(`${WEB}/my/time-off`);
  await phone.getByRole('button', { name: 'Request time off' }).click();
  const off = dialog(phone, 'Request time off');
  await off.getByLabel('First day').fill('2027-03-01');
  await off.getByLabel('Last day').fill('2027-03-02');
  await off.getByRole('button', { name: 'Send request' }).click();
  await expect(phone.getByText('Waiting')).toBeVisible();
  await phone.context().close();
});
