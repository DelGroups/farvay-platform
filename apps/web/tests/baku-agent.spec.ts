import { expect, test } from '@playwright/test';
import { watch } from './helpers';

// What an agent or a screen reader does on the Baku page: names and roles only, motion off.
// Ported from the approved design's own agent test.
test('an agent finds prices on the Baku page and goes on to book', async ({ page }) => {
  const w = watch(page);
  const R = (role: 'link' | 'button' | 'tab' | 'heading', name: string) => page.getByRole(role, { name });
  await page.goto('/baku');
  await expect(R('heading', 'Baku').first()).toBeAttached();

  // fixed prices lead straight to the right page and choice
  await expect(R('link', 'Book an economy sedan, Baku airport (GYD) to City centre, 28 AZN')).toHaveAttribute(
    'href',
    /^\/baku\/transfers#transfer--gyd--city-centre--sedan/,
  );
  await expect(R('link', 'See hotels in Old City')).toHaveAttribute('href', /^\/baku\/hotels/);

  await R('link', 'Book an economy sedan, Baku airport (GYD) to City centre, 28 AZN').click();
  await page.waitForURL(/\/baku\/transfers#transfer--gyd--city-centre/);
  await expect(page.locator('#transfer .say1')).toHaveText(/28 AZN/);
  w.check();
});

test('the Baku panel opens the transfer page with the trip filled in', async ({ page }) => {
  await page.goto('/baku');
  await page.getByRole('tab', { name: 'Transfers' }).click();
  await page.getByLabel('From').first().fill('Baku airport');
  await page.getByRole('button', { name: 'Get offers' }).click();
  await page.waitForURL(/\/baku\/transfers#transfer/);
});
