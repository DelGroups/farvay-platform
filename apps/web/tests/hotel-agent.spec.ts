import { expect, test } from '@playwright/test';
import { watch } from './helpers';

// An AI agent's run through the hotel pages. Ported from the approved design's own agent test.
test('an agent asks hotels for a better price and books', async ({ page, isMobile }) => {
  const w = watch(page);
  page.setDefaultTimeout(8000);
  await page.goto('/baku/hotels#hotels');
  await page.getByRole('combobox', { name: 'Where' }).click();
  await page.getByRole('option', { name: /^Seafront/ }).click();
  if (!isMobile) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Dates/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /^Guests/ }).click();
  await page.getByRole('button', { name: 'One child more' }).click();
  await page.getByLabel('Age of child 1').selectOption('6');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();

  if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('checkbox', { name: /Free cancellation/ }).check();
  if (isMobile) await page.getByRole('button', { name: /^Show \d/ }).click();
  await page.getByRole('link', { name: 'See rooms at Harbour Light Hotel' }).click();
  await page.locator('#s-rooms').scrollIntoViewIfNeeded();

  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('link', { name: /Seafront/ }).first().click();
  await page.getByRole('button', { name: /^Ask for a better price/ }).click();
  await page.locator('#a-mail').fill('anna@example.com');
  await page.getByRole('button', { name: /^Ask (\d+ hotels|this hotel$)/ }).click();
  await page.getByRole('button', { name: /^Book / }).first().click({ timeout: 15000 });

  await page.locator('#f21 button[type=submit]').click();
  await page.locator('#d-name').fill('Anna Weber');
  await page.locator('#d-mail').fill('anna@example.com');
  await page.locator('#d-phone').fill('+49 151 2345678');
  await page.locator('#f21 button[type=submit]').click();
  await page.locator('[data-act=paid]').click();
  await expect(page.locator('#booked')).toHaveText(/Booked/);
  w.check();
});

test('a search from an address opens the results', async ({ page }) => {
  await page.goto('/baku/hotels?checkin=2027-03-05&checkout=2027-03-07&adults=2&area=old-city');
  await expect(page.locator('#h-results')).toHaveText(/Old City: 4 hotels/);
});

test('reserve a room at the shown price', async ({ page }) => {
  await page.goto('/baku/hotels#hotel-lantern');
  await page.getByRole('button', { name: /^Reserve Twin room, breakfast included/ }).click();
  await expect.poll(() => page.evaluate(() => document.body.dataset.v)).toBe('details');
});
