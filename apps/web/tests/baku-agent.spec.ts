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

test('a ticket on the Baku page opens that place on the ticket page', async ({ page }) => {
  const w = watch(page);
  await page.goto('/baku');
  await page.getByRole('link', { name: 'Book Maiden Tower, 19 AZN' }).click();
  await page.waitForURL(/\/baku\/tickets#ticket-maiden-tower/);
  await expect(page.locator('.v.on h1').first()).toHaveText(/Maiden Tower/);
  w.check();
});

// Del 2027-01-01: the search bar had no tours. Tours is the fourth choice on Home and Baku and opens that tour's page.
test('Tours in the Baku search bar opens the chosen tour for the chosen people', async ({ page }) => {
  const w = watch(page);
  await page.goto('/baku');
  await page.getByRole('tab', { name: 'Tours' }).click();
  await page.getByRole('combobox', { name: 'Tour', exact: true }).selectOption('gobustan');
  await page.getByRole('combobox', { name: 'People' }).selectOption('3');
  await page.getByRole('button', { name: 'See tours' }).click();
  await page.waitForURL(/\/baku\/tours#tour-gobustan--group--\d{4}-\d\d-\d\d--3a0k$/);
  await expect(page.locator('h1:visible').first()).toHaveText(/Gobustan/);
  w.check();
});

test('the tours page opens from the bar without JavaScript too', async ({ request, page }) => {
  expect(await (await request.get('/')).text()).toContain('data-t="tour"');
  await page.goto('/baku/tours?tour=&day=&people=2');
  await expect(page).toHaveURL(/\/baku\/tours#start$/);
});
