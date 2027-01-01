import { expect, test } from '@playwright/test';
import { watch, ownAddress } from './helpers';

ownAddress(test, 2);

// The approved tour pages (W13) on the site (ADR 0027): a seat in a small group is booked and paid for real (the test
// payment page answers), and a private tour's request brings the companies' offers, one is chosen and paid.
const inDays = (n: number) => new Date(Date.now() + 4 * 36e5 + n * 864e5).toISOString().slice(0, 10);

test('a small group: seats booked at the fixed price and paid', async ({ page }) => {
  const w = watch(page);
  await page.goto(`/baku/tours#tour-gobustan--group--${inDays(21)}--2a0k`);
  await expect(page.locator('html')).toHaveAttribute('data-live', 'on');
  await page.locator('#fbook [type=submit]').click();
  await expect(page.locator('#ask')).toBeVisible();
  await page.locator('#fask [data-nobag]').check();
  await page.locator('#d-name').fill('Alex Morgan');
  await page.locator('#d-mail').fill('alex@example.com');
  const made = page.waitForResponse((r) => r.url().endsWith('/api/v1/tours/bookings') && r.request().method() === 'POST');
  await page.locator('#fask [type=submit]').click();
  const res = await made;
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.booking).toMatchObject({ mode: 'group', status: 'awaiting_payment', total: 90 });
  await expect(page.locator('#pay')).toBeVisible();
  await page.getByRole('button', { name: 'The payment goes through' }).click();
  await expect(page.locator('#booked')).toBeVisible();
  const mine = await (await page.request.get(`/api/v1/tours/bookings/${body.booking.id}`)).json();
  expect(mine.booking.status).toBe('paid');
  w.check();
});

test('a private tour: the request brings offers, one is chosen and paid', async ({ page }, info) => {
  const w = watch(page);
  await page.goto(`/baku/tours#tour-gobustan--private--${inDays(22)}--2a0k`);
  await expect(page.locator('html')).toHaveAttribute('data-live', 'on');
  await page.locator('#fbook [type=submit]').click();
  await expect(page.locator('#ask')).toBeVisible();
  await page.locator('#d-place').fill('Hotel on Nizami Street');
  await page.locator('#fask [data-bg="medium|1"]').click();
  await page.locator('#d-name').fill('Sam Lee');
  await page.locator('#d-mail').fill(`tours-${info.project.name}@example.com`);
  const code = page.waitForResponse((r) => r.url().includes('/send-verification-otp'));
  await page.locator('#fask [type=submit]').click();
  await code;
  await page.locator('#code13-in').fill('123456');
  const made = page.waitForResponse((r) => r.url().endsWith('/api/v1/tours/bookings') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send the request' }).click();
  const res = await made;
  expect(res.status()).toBe(201);
  const { booking } = await res.json();
  expect(booking.offers).toHaveLength(3);
  await expect(page.locator('#sent')).toContainText('Answered:');
  await page.locator('#sent').getByRole('link', { name: 'See 3 offers' }).click();
  await expect(page.locator('#offers')).toBeVisible();
  const first = booking.offers[0];
  // Del (2027-01-01): open an offer in full with the company's reviews, and compare offers side by side, before choosing.
  const card = page.locator(`#offer-${first.id}`);
  await card.getByText('See the whole offer and reviews').click();
  await expect(card.locator('.rv13 li').first()).toContainText('sample review');
  await expect(page.locator('#cmp13')).toContainText('Tick “Compare” on two or three offers');
  await card.getByLabel(`Compare ${first.company.name}`).check();
  await page.getByLabel(`Compare ${booking.offers[1].company.name}`).check();
  await expect(page.locator('#cmp13 table th[scope=col]')).toHaveCount(2);
  await expect(page.locator('#cmp13 table')).toContainText('Guide speaks');
  await page.locator('#cmp13').getByRole('button', { name: `Choose ${first.company.name} for ${first.price} AZN` }).click();
  await expect(page.locator('#pay')).toBeVisible();
  await page.getByRole('button', { name: 'The payment goes through' }).click();
  await expect(page.locator('#booked')).toBeVisible();
  await expect(page.locator('#booked')).toContainText(first.company.name);
  const mine = await (await page.request.get(`/api/v1/tours/bookings/${booking.id}`)).json();
  expect(mine.booking).toMatchObject({ status: 'paid', total: first.price, company: first.company.name });
  w.check();
});
