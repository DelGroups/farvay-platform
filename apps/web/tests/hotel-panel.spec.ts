import { expect, test, type Page } from '@playwright/test';
import { watch } from './helpers';

// A hotel signs in to the partner panel, confirms a real booking within 30 minutes, and answers a "better price" question.
const view = (page: Page) => page.evaluate(() => document.body.dataset.v);
const key = () => `hp-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'phone' ? '198.51.100.81' : '198.51.100.80' });
});

test('a hotel confirms a booking and gives a lower price from its panel', async ({ page, playwright, baseURL }, info) => {
  const w = watch(page);
  const phone = info.project.name === 'phone';
  // Its own sign-in address per screen size and retry, so no other test's sign-ins count against its limit.
  const guest = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.18.10.${10 + info.retry * 2 + (phone ? 1 : 0)}` } });
  const email = `hotel-guest-${info.project.name}-${Date.now()}@example.com`;
  await guest.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  await guest.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  const stay = { checkIn: day(phone ? 40 : 41), checkOut: day(phone ? 42 : 43), adults: 2, childAges: [], rooms: 1 };
  const made = await (
    await guest.post('/api/v1/hotels/bookings', {
      headers: { 'Idempotency-Key': key() },
      data: { stay, guestName: phone ? 'Omar Haddad' : 'Tom Baker', hotelId: 'north-wind', room: 'double', rate: 'flex' },
    })
  ).json();
  await guest.post(`/pay/sandbox/${made.payment.id}`, { form: { outcome: 'succeeded' }, maxRedirects: 0 });
  const ask = await (await guest.post('/api/v1/hotels/price-requests', { headers: { 'Idempotency-Key': key() }, data: { stay, hotelIds: ['north-wind'] } })).json();

  await page.goto('/partner#signin');
  await page.locator('#i-who').fill(`${info.project.name}@demo-hotel.example`);
  await page.locator('#f-in button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('code');
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  await expect(page.locator('body')).toContainText('North Wind Hotel (sample)');
  await expect(page.locator('body')).not.toContainText('Anna Weber'); // the design's sample guests are gone
  // No sample left on Today: the real clock runs (not the design's 14:20) and the week's sum is not the sample 1,284 AZN.
  const hour = (back: number) => new Date(Date.now() + 4 * 36e5 - back).toISOString().slice(11, 13);
  await expect(page.locator('#main')).toContainText(new RegExp(`(${hour(0)}|${hour(60e3)}):\\d\\d in Baku`));
  await expect(page.locator('#main')).not.toContainText('1,284 AZN');

  // The booking waits for the hotel: confirm it.
  await page.goto(`/partner#booking-${made.booking.id}`);
  await expect.poll(() => view(page)).toBe('booking');
  await expect(page.locator('#main')).toContainText(phone ? 'Omar, 2 nights' : 'Tom, 2 nights');
  await expect(page.locator('#main')).not.toContainText(phone ? 'Haddad' : 'Baker'); // the full name comes with the yes
  await page.getByRole('button', { name: 'Confirm the booking' }).click();
  await expect(page.locator('#toasts')).toContainText('Confirmed. The guest knows');
  expect((await (await guest.get(`/api/v1/hotels/bookings/${made.booking.id}`)).json()).booking.status).toBe('confirmed');

  // The "better price" question: a lower total for the stay.
  const qs = (await (await page.request.get('/api/v1/partner/hotel/price-questions')).json()).questions;
  const q = qs.find((x: { checkIn: string }) => x.checkIn === stay.checkIn);
  await page.goto(`/partner#request-${q.id}`);
  await expect.poll(() => view(page)).toBe('request');
  await page.locator('#o-az').fill(String(q.shown - 15));
  await page.locator('#o-az').dispatchEvent('input');
  await page.locator('#f-offer button[type=submit]').click();
  await expect(page.locator('#toasts')).toContainText('Your lower price is with the traveller');
  const r = await (await guest.get(`/api/v1/hotels/price-requests/${ask.id}`)).json();
  expect(r.answers[0]).toMatchObject({ total: q.shown - 15, status: 'open' });
  await guest.dispose();
  w.check();
});
