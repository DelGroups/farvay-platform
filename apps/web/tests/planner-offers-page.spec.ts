import { expect, test } from '@playwright/test';
import { ownAddress, watch } from './helpers';

ownAddress(test, 8);
const key = () => `po-${Math.random().toString(36).slice(2)}-${Date.now()}`;

// Offers on the trip plan and one price for the whole way (ADR 0040): a company prices the whole trip, the traveller takes
// it on the plan and pays every part on one page.
test('the traveller takes one company for the whole way on the plan and pays on one page', async ({ page, playwright, baseURL }, info) => {
  const w = watch(page);
  const phone = info.project.name === 'phone';
  const first = new Date(Date.now() + (phone ? 41 : 40) * 864e5).toISOString().slice(0, 10);
  await page.goto(`/plan#plan--${first}--2a0k--baku2-gabala1`);
  await expect(page.locator('html')).toHaveAttribute('data-live', 'on');
  await page.getByRole('button', { name: 'Get offers for all' }).first().click();
  await page.locator('#fask [data-nobag]').check();
  await page.locator('#fask input[name=cls][value="sedan.comfort"]').check();
  await page.locator('#d-name').fill('Alex Morgan');
  await page.locator('#d-mail').fill(`plan-offers-${info.project.name}-${Date.now()}@example.com`);
  await page.locator('#fask [type=submit]').click();
  await page.locator('#code35-in').fill('123456');
  const made = page.waitForResponse((r) => r.url().endsWith('/api/v1/trips') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send the requests' }).click();
  const { trip } = await (await made).json();
  expect(trip.links.plan).toContain(`/plan?trip=${trip.id}#plan--`);

  // A company sees the trip as one whole way in its panel, and sends one price for it.
  const co = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.18.8.${phone ? 21 : 20}`, origin: baseURL! } });
  const email = `way-${info.project.name}@demo-partner.example`;
  await co.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  await co.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  const list = await (await co.get('/api/v1/partner/way/requests')).json();
  const mine = list.trips.find((t: { tripId: string }) => t.tripId === trip.id);
  expect(mine.parts.length).toBeGreaterThanOrEqual(2);
  // The panel shows it as one whole trip, with a price box for each part.
  const panel = await page.context().browser()!.newPage({ extraHTTPHeaders: { 'x-forwarded-for': `198.18.8.${phone ? 31 : 30}` } });
  await panel.goto('/partner#signin');
  await panel.locator('#i-who').fill(email);
  await panel.locator('#f-in button[type=submit]').click();
  await expect.poll(() => panel.evaluate(() => document.body.dataset.v)).toBe('code');
  await panel.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => panel.evaluate(() => document.body.dataset.v), { timeout: 10000 }).toBe('today');
  await panel.goto(`/partner#request-${trip.id}`);
  await panel.reload();
  await expect(panel.locator('#f-way')).toBeVisible();
  await expect(panel.locator('#f-way [data-wp]')).toHaveCount(mine.parts.length);
  await panel.close();
  const total = 60 * mine.parts.length;
  const sent = await co.post(`/api/v1/partner/way/requests/${trip.id}/offers`, {
    headers: { 'Idempotency-Key': key() },
    data: { total, carModel: 'Toyota Camry', carYear: 2023, note: 'Same driver every day', luggageChecked: true },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  const way = await sent.json();

  // The traveller's plan shows it; they choose it, check the list and go to one payment page.
  await page.goto(trip.links.plan);
  await expect.poll(() => page.evaluate(() => (window as unknown as { PLAN_OFFERS: { way?: unknown[] } }).PLAN_OFFERS.way?.length ?? 0), { timeout: 10000 }).toBe(1);
  await page.evaluate(() => (location.hash = '#choose--way'));
  await page.locator(`[data-wy="${way.id}"]`).first().click();
  await page.evaluate(() => (location.hash = '#review'));
  await expect(page.locator('#review')).toContainText('the whole way');
  await page.locator('#review [data-act=pay9]').click();
  await page.locator('#phone35-p').fill('+44 7700 900123');
  await page.locator('#phone35 button[value=ok]').click();
  await expect(page).toHaveURL(/\/pay\/sandbox\/group\//);
  await expect(page.locator('main')).toContainText(`Pay for ${mine.parts.length} parts of your trip`);
  await expect(page.locator('.sum')).toHaveText(`${total} AZN`);
  await page.getByRole('button', { name: 'The payment goes through' }).click();
  await expect(page.locator('main')).toContainText('Paid');

  // Back on the plan, the whole way is booked.
  const after = await (await page.request.get(`/api/v1/trips/${trip.id}/offers`)).json();
  expect(after.wdone).toBe(way.id);
  w.check();
});
