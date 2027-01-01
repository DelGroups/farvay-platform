import { expect, test, type Page } from '@playwright/test';
import { watch } from './helpers';

// A transfer company signs in to the partner panel, sees a real request, sends a price, and sees the booking it won.
// Signed out, the panel shows only the sign-in and joining pages, and never a Ride2Room number.
const view = (page: Page) => page.evaluate(() => document.body.dataset.v);
const key = () => `pa-${Math.random().toString(36).slice(2)}-${Date.now()}`;

test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'phone' ? '198.51.100.51' : '198.51.100.50' });
});

test('signed out: only sign-in, no sample company, kept out of search', async ({ page, request }) => {
  const w = watch(page);
  await page.goto('/partner#requests');
  await expect.poll(() => view(page)).toBe('signin');
  await expect(page.locator('body')).not.toContainText('Caspian Line');
  const res = await request.get('/partner');
  expect(res.headers()['x-robots-tag']).toContain('noindex');
  expect(await res.text()).not.toMatch(/rules\.sample|share:\s*\{/);
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/partner');
  expect(await (await request.get('/llms.txt')).text()).not.toContain('/partner');
  w.check();
});

test('a company signs in, prices a request and sees the booking', async ({ page, playwright, baseURL }, info) => {
  const w = watch(page);
  // A traveller asks for offers through the API.
  const traveller = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${info.project.name === 'phone' ? 53 : 52}` } });
  const rider = `rider-${info.project.name}-${Date.now()}@example.com`;
  await traveller.post('/api/auth/email-otp/send-verification-otp', { data: { email: rider, type: 'sign-in' } });
  await traveller.post('/api/auth/sign-in/email-otp', { data: { email: rider, otp: '123456' } });
  const pickupAt = new Date(Date.now() + 5 * 864e5).toISOString();
  const { request: req } = await (
    await traveller.post('/api/v1/transfers/requests', {
      headers: { 'Idempotency-Key': key() },
      data: { from: 'Baku airport', to: 'Gobustan', pickupAt, car: 'sedan', level: 'comfort', people: 3, bags: 2 },
    })
  ).json();

  await page.goto('/partner#signin');
  await page.locator('#i-who').fill(`${info.project.name}@demo-partner.example`);
  await page.locator('#f-in button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('code');
  // The code step sends itself at the sixth number.
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  await expect(page.locator('body')).toContainText('Demo Transfers (sample)');

  await page.goto(`/partner#request-${req.id}`);
  await expect.poll(() => view(page)).toBe('request');
  await expect(page.locator('#main')).toContainText('Baku airport → Gobustan');
  await page.locator('#o-az').fill('70');
  await page.locator('#o-az').dispatchEvent('input');
  await page.locator('#f-offer button[type=submit]').click();
  await expect(page.locator('#toasts')).toContainText('Your offer is with the traveller');

  const offers = (await (await traveller.get(`/api/v1/transfers/requests/${req.id}/offers`)).json()).offers;
  const mine = offers.find((o: { company: { name: string } }) => o.company.name === 'Demo Transfers (sample)');
  expect(mine).toMatchObject({ total: 70 });

  // Price rules: kept on the server (ADR 0035). A new rule starts switched off, so no other test gets its prices.
  await page.goto('/partner#prices');
  await expect.poll(() => view(page)).toBe('prices');
  await page.locator('[data-rule="add"]').first().click();
  await expect.poll(() => view(page)).toBe('price');
  await page.locator('#r-n').fill(`Airport ${info.project.name}`);
  await page.locator('#r-n').dispatchEvent('change');
  await page.locator('#f-rule button[type=submit]').click();
  await expect(page.locator('#toasts')).toContainText('Saved');
  await expect
    .poll(async () => (await (await page.request.get('/api/v1/partner/price-rules')).json()).rules.map((r: { name: string; on: boolean }) => `${r.name}:${r.on}`), { timeout: 5000 })
    .toContain(`Airport ${info.project.name}:false`);

  // Cars: the company's own list from the server; a new car is saved and waits for its check.
  await page.goto('/partner#stock');
  await expect.poll(() => view(page)).toBe('stock');
  await expect(page.locator('#main')).toContainText('99-CD-518');
  // Search in the top bar (laptop; the phone layout has none) finds the company's own cars from the server's data.
  if (info.project.name !== 'phone') {
    await page.locator('#g3').fill('99-CD');
    await page.locator('#g3').dispatchEvent('input');
    await expect(page.locator('#g3r')).toBeVisible();
    await expect(page.locator('#g3r')).toContainText('99-CD-518');
    await page.locator('#g3').fill('');
    await page.locator('#g3').dispatchEvent('input');
  }
  await page.getByRole('button', { name: 'Add a car' }).first().click();
  const plate = `${info.project.name === 'phone' ? 'PH' : 'LT'}-${Date.now() % 100000}`;
  await page.locator('#n-car').fill('Hyundai Sonata, blue');
  await page.locator('#n-pl').fill(plate);
  await page.locator('#n-k').selectOption('Sedan');
  await page.locator('#n-lv').selectOption('Comfort');
  await page.locator('#dlg [data-a="yes"]').click();
  await expect(page.locator('#toasts')).toContainText('once its photos and papers are checked');
  const added = (await (await page.request.get('/api/v1/partner/cars')).json()).cars.find((c: { plate: string }) => c.plate === plate);
  expect(added).toMatchObject({ model: 'Hyundai Sonata, blue', status: 'checking', car: 'sedan', level: 'comfort' });
  await expect(page.locator('#main')).toContainText('Hyundai Sonata, blue');
  expect((await page.request.delete(`/api/v1/partner/cars/${added.id}`, { headers: { 'Idempotency-Key': key() } })).status()).toBe(200);

  // Team: the real team; the owner invites a driver by work email and takes them off again.
  await page.goto('/partner#team');
  await expect.poll(() => view(page)).toBe('team');
  await expect(page.locator('#main')).toContainText('(you)');
  await page.getByRole('button', { name: 'Invite a person' }).click();
  const mate = `mate-${info.project.name}-${Date.now()}@example.com`;
  await page.locator('#n-name').fill('Test Driver');
  await page.locator('#n-who').fill(mate);
  await page.locator('#dlg [data-a="yes"]').click();
  await expect(page.locator('#toasts')).toContainText('They sign in at this page');
  await expect(page.locator('#main')).toContainText('Test Driver');
  await page.getByRole('button', { name: 'Remove Test Driver' }).click();
  await expect(page.locator('#toasts')).toContainText('Taken off the team');
  await expect(page.locator('#main')).not.toContainText('Test Driver');
  w.check();
});

for (const [who, email, words] of [
  ['a real company', 'owner@real-check.example', /does not open on a test site/i],
  ['a stranger', 'someone@example.com', null],
] as const) {
  test(`the sample code does not open the panel for ${who}`, async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'one size is enough for a refusal');
    await page.goto('/partner#signin');
    await page.locator('#i-who').fill(email);
    await page.locator('#f-in button[type=submit]').click();
    await expect.poll(() => view(page)).toBe('code');
    await page.locator('#i-code').pressSequentially('123456');
    if (words) {
      await expect(page.locator('#e-code')).toContainText(words);
      expect(await view(page)).toBe('code');
    } else {
      // The approved sign-in (2027-01-01): an email on no company's team gets "This email has no company yet".
      await expect.poll(() => view(page)).toBe('noaccess');
      await expect(page.locator('#main')).toContainText(email);
    }
    const me = await page.request.get('/api/v1/partner/me');
    expect(me.status()).toBe(401);
  });
}
