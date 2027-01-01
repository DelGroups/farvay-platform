import { expect, test } from '@playwright/test';
import { ownAddress, watch } from './helpers';

// The hotel request with wishes (ADR 0033): the page's filters, plus room size, reach the hotels.
// Its own address: guest sign-in tries are limited per address.
ownAddress(test, 6);

test('the filters, with room size, go to the hotels as wishes', async ({ page, isMobile }) => {
  const w = watch(page);
  page.setDefaultTimeout(8000);
  await page.goto('/baku/hotels#results--x--2027-03-05--2027-03-08--2');
  if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('checkbox', { name: /Breakfast included/ }).check();
  // room size sits with the page's own filters and counts hotels like them: 30 m² or more = the 5-star hotels and 4-star family rooms
  await expect(page.getByRole('group', { name: 'Room size' })).toBeVisible();
  await page.getByRole('radio', { name: /^30 m² or more/ }).check();
  await expect(page.getByRole('radio', { name: /^30 m² or more/ })).toBeChecked();
  await page.getByRole('radio', { name: /^Two single beds/ }).check();
  await expect(page.getByRole('radio', { name: /^30 m² or more/ })).toBeChecked(); // kept when the page redraws
  if (isMobile) await page.getByRole('button', { name: /^Show \d/ }).click();
  await expect(page.getByRole('button', { name: /^Filters \(3\)/ }).or(page.locator('[data-t="fbtn"]', { hasText: 'Filters (3)' })).first()).toBeAttached();

  let body: { wants?: unknown; items?: { room: string }[] } | null = null;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/hotels/price-requests') body = r.postDataJSON();
  });
  await page.getByRole('button', { name: /^Ask for a better price/ }).first().click();
  await expect(page.locator('[data-t="asksum"]')).toHaveText(/the filters you chose/);
  await page.locator('#a-mail').fill('anna@example.com');
  await page.getByRole('button', { name: /^Ask (\d+ hotels|this hotel$)/ }).click();
  await expect.poll(() => body, { timeout: 10_000 }).not.toBeNull();
  expect(body!.wants).toEqual({ minRoomM2: 30, beds: 'twin', breakfast: true });
  // only 5-star deluxe twins are 30 m² with two single beds
  expect(body!.items!.every((i) => i.room === 'twin')).toBe(true);
  w.check();
});
