import { expect, test } from '@playwright/test';

test('admin portal reads service status through the API client', async ({ page }) => {
  await page.goto('http://localhost:3002/dev/preview');

  await expect(page.getByRole('row', { name: 'API up' })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Database ready' })).toBeVisible();
});
