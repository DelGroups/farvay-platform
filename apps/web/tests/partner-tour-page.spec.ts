import { expect, test, type Page } from '@playwright/test';
import { watch } from './helpers';

// A tour company signs in to the partner panel, sees a real private request (first name only) and sends its one price.
const view = (page: Page) => page.evaluate(() => document.body.dataset.v);
const key = () => `tp-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'phone' ? '198.51.100.91' : '198.51.100.90' });
});

test('a tour company answers a private request from its panel', async ({ page, playwright, baseURL }, info) => {
  const w = watch(page);
  const phone = info.project.name === 'phone';
  const guest = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${phone ? 93 : 92}`, origin: baseURL! } });
  const email = `tour-guest-${info.project.name}-${Date.now()}@example.com`;
  await guest.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  await guest.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  const made = await guest.post('/api/v1/tours/bookings', {
    headers: { 'Idempotency-Key': key() },
    data: { tour: 'gobustan', mode: 'private', day: day(phone ? 12 : 13), adults: 2, car: 'suv', place: 'Hotel on Nizami Street 10', bags: { medium: 2 }, name: 'Lina Park', email, note: 'We like photos' },
  });
  expect(made.status(), await made.text()).toBe(201);
  const { booking } = await made.json();

  await page.goto('/partner#signin');
  await page.locator('#i-who').fill(`${info.project.name}@demo-tours.example`);
  await page.locator('#f-in button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('code');
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  await expect(page.locator('body')).toContainText('Caspian Trails (sample)');
  await expect(page.locator('body')).not.toContainText('Clara Novak'); // the design's sample bookings are gone

  await page.goto(`/partner#request-${booking.id}`);
  await page.reload();
  await expect(page.locator('#f-tour')).toBeVisible();
  await expect(page.locator('#main')).toContainText('Lina');
  await expect(page.locator('#main')).not.toContainText('Park');
  await expect(page.locator('#main')).not.toContainText('Nizami');
  await page.locator('#o-az').fill('240');
  await page.locator('#o-az').dispatchEvent('input');
  const lang = page.locator('[name=glang][value=English]');
  if (!(await lang.isChecked())) await lang.check();
  const ok = page.locator('#lg-ok');
  if (await ok.count()) await ok.check();
  await page.locator('#f-tour button[type=submit]').click();
  const sent = page.waitForResponse((r) => r.url().endsWith(`/api/v1/partner/tour/requests/${booking.id}/offers`) && r.request().method() === 'POST');
  await page.getByRole('button', { name: /^Send for 240 AZN/ }).click();
  expect((await sent).status()).toBe(201);
  await expect(page.locator('#toasts')).toContainText('Your price is with the traveller');

  // The traveller sees the company's price beside the samples.
  const mine = await (await guest.get(`/api/v1/tours/bookings/${booking.id}`)).json();
  expect(mine.booking.offers.some((o: { price: number }) => o.price === 240)).toBe(true);
  w.check();
});
