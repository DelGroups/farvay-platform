import { expect, test, type Page } from '@playwright/test';
import { placeById, sampleSeats } from '@/lib/tickets';
import { watch } from './helpers';

// A ticket seller signs in to the partner panel, sees tomorrow's real visitors and checks codes at the door.
const view = (page: Page) => page.evaluate(() => document.body.dataset.v);
const key = () => `tp-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'phone' ? '198.51.100.96' : '198.51.100.95' });
});

test('a ticket seller sees its visitors and checks a code', async ({ page, playwright, baseURL }, info) => {
  const w = watch(page);
  const phone = info.project.name === 'phone';
  const guest = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${phone ? 98 : 97}` } });
  const email = `cruise-guest-${info.project.name}-${Date.now()}@example.com`;
  await guest.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  await guest.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  const d = phone ? 2 : 3;
  const slot = placeById('bay-cruise')!.slots!.find((t) => sampleSeats(day(d), t) >= 2)!;
  const a = await (
    await guest.post('/api/v1/tickets/orders', {
      headers: { 'Idempotency-Key': key() },
      data: { name: 'Lea Martin', email: 'lea@example.com', phone: '+994 50 123 45 67', items: [{ place: 'bay-cruise', day: day(d), slot, quantities: { adult: 2 } }] },
    })
  ).json();
  await guest.post(`/pay/sandbox/${a.payment.id}`, { form: { outcome: 'succeeded' }, maxRedirects: 0 });
  const code = (await (await guest.get(`/api/v1/tickets/orders/${a.order.id}`)).json()).order.tickets[0].code;

  await page.goto('/partner#signin');
  await page.locator('#i-who').fill(`${info.project.name}@demo-tickets.example`);
  await page.locator('#f-in button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('code');
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  await expect(page.locator('body')).toContainText('Bay Cruises Baku (sample)');

  // The departure shows real counts, never the design's sample visitors.
  await page.goto(`/partner#booking-${day(d)}_${slot.replace(':', '')}`);
  await expect.poll(() => view(page)).toBe('booking');
  await expect(page.locator('#main')).toContainText(`Evening bay cruise, ${slot}`);
  await expect(page.locator('#main')).toContainText('2 guests, 1 order');
  await expect(page.locator('#main')).not.toContainText('Tom Baker');

  // At the door: a ticket for another day, and a number nobody sold.
  await page.goto('/partner#scan');
  await expect.poll(() => view(page)).toBe('scan');
  await page.locator('#i-scan').fill(code);
  await page.locator('#f-scan button[type=submit]').click();
  await expect(page.locator('#res')).toContainText('Not for today');
  await expect(page.locator('#res')).toContainText(`2 adults, at ${slot} on `);
  await page.locator('#i-scan').fill('ZZZZZZ');
  await page.locator('#f-scan button[type=submit]').click();
  await expect(page.locator('#res')).toContainText('We don’t know this number');
  await guest.dispose();
  w.check();
});
