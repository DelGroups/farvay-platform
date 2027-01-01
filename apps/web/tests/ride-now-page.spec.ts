import { expect, test } from '@playwright/test';
import { at, ownAddress, watch } from './helpers';

ownAddress(test, 5);

// Ride now on the page (ADR 0032): "Request this car" signs in with the email code, asks for real, the nearest company
// says yes, and the traveller pays before the driver comes.
test('ride now: signed in with a code, the nearest driver says yes, paid for real', async ({ page }, info) => {
  const w = watch(page);
  const bt = (n: string | RegExp, o: { exact?: boolean } = {}) => page.getByRole('button', { name: n, ...o });
  await page.goto('/baku/transfers#transfer-now');
  const tr = page.locator('#transfer');
  await expect(tr.getByRole('radio', { name: 'Ride now' })).toBeChecked();
  await tr.getByLabel('To', { exact: true }).fill('Fairmont Baku');
  await bt('See cars').click();
  await at(page, '#now');
  // The luggage by size comes first, as in the design.
  await bt('Request this car').click();
  await expect(page.locator('#m-lug')).toBeVisible();
  for (let i = 0; i < 2; i++) await page.locator('#now').getByRole('button', { name: 'One large bag more', exact: true }).click();

  // Signed out: the email code first, then the nearest driver is asked.
  await bt('Request this car').click();
  await at(page, '#request');
  await page.getByLabel('Email', { exact: true }).fill(`ride-now-${info.project.name}-${Date.now()}@example.com`);
  const sent = page.waitForResponse((r) => r.url().includes('/send-verification-otp'));
  await page.locator('#f14').getByRole('button').first().click();
  await sent;
  await page.getByLabel('6 digit code').fill('123456');
  const asked = page.waitForResponse((r) => r.url().endsWith('/api/v1/transfers/requests') && r.request().method() === 'POST');
  await page.locator('#b14').click();
  const req = await asked;
  expect(req.status(), await req.text()).toBe(201);
  expect(req.request().postDataJSON()).toMatchObject({ mode: 'now', to: 'Fairmont Baku', luggage: { large: 2 } });
  await at(page, '#now-finding');
  await page.screenshot({ path: `test-results/now-${info.project.name}.png` });

  // The sample company says yes in a few seconds: the traveller pays before the driver comes.
  await at(page, '#pay');
  await expect(page.locator('#pay')).toContainText('28 AZN');
  await bt('The payment goes through').click();
  await page.waitForFunction(() => location.hash === '#booked' || location.hash.startsWith('#live'));
  const live = await page.evaluate(() => JSON.parse(sessionStorage.getItem('farvay-live') || '{}'));
  const b = await page.request.get(`/api/v1/bookings/${live.booking}`);
  expect((await b.json()).booking.status).toBe('paid');
  expect((await b.json()).request).toMatchObject({ mode: 'now', from: 'Heydar Aliyev Airport', to: 'Fairmont Baku' });

  // Signed in now: a second ride now is asked at once, and "Cancel, free" stops it on the server.
  await page.goto('/baku/transfers#now');
  const again = page.waitForResponse((r) => r.url().endsWith('/api/v1/transfers/requests') && r.request().method() === 'POST');
  await bt('Request this car').click();
  const second = (await (await again).json()).request.id as string;
  await at(page, '#now-finding');
  const stopped = page.waitForResponse((r) => r.url().endsWith(`/requests/${second}/cancel`));
  await bt('Cancel, free').click();
  expect((await stopped).status()).toBe(200);
  await at(page, '#now');
  expect((await (await page.request.get(`/api/v1/transfers/requests/${second}`)).json()).request.status).toBe('cancelled');
  expect(w.problems).toEqual([]);
});
