import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// Reports (ADR 0017): owners and the money team see the last 30 days from real bookings and payments; support does not.
// No traveller's name, email or phone is in them.

type Device = { addDevice: (n?: string) => Promise<unknown>; confirmDevice: () => Promise<unknown> };
declare global {
  interface Window {
    farvayDevice: Device;
  }
}

// A fresh address range each run: sign-in tries are limited per address, and a local test server may be reused.
// This file's own address range, so other admin tests' sign-ins never share its rate limit.
let ip = 1 + Math.floor(Math.random() * 200);
async function person(context: BrowserContext, email: string) {
  const origin = new URL(test.info().project.use.baseURL ?? 'http://localhost:3100').origin;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.18.1.${ip++ % 250}`, origin });
  const page = await context.newPage();
  await page.goto('/robots.txt');
  await page.addScriptTag({ url: '/live/webauthn.js' });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });
  const signIn = async () => {
    const sent = await page.request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
    expect(sent.ok(), await sent.text()).toBe(true);
    const r = await page.request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
    expect(r.ok(), await r.text()).toBe(true);
  };
  const run = (what: 'addDevice' | 'confirmDevice') =>
    page.evaluate(async (w) => {
      try {
        await window.farvayDevice[w]();
        return 'ok';
      } catch (e) {
        return String((e as { code?: string }).code || (e as Error).message);
      }
    }, what);
  const newDevice = async () => {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
    });
  };
  const api = (p: Page = page) => ({
    get: (u: string) => p.request.get(u),
    post: (u: string, data: unknown = {}) => p.request.post(u, { data }),
    patch: (u: string, data: unknown) => p.request.patch(u, { data }),
  });
  return { page, signIn, run, newDevice, api: api(), signOut: () => page.evaluate(() => fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status)) };
}
test.beforeEach(({}, info) => test.skip(info.project.name === 'phone', 'server rules: one size is enough'));

test('reports count real bookings and are for owners and money only', async ({ browser, playwright, baseURL }) => {
  const guest = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.131', origin: baseURL! } });
  const email = `report-guest-${Date.now()}@example.com`;
  await guest.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  expect((await guest.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
  const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

  // Test team members with their roles (ADMIN_DEMO_EMAIL): owners are not used here, another test removes them.
  const c2 = await browser.newContext();
  const money = await person(c2, 'report-money@demo-admin.example');
  await money.signIn();
  expect(await money.run('addDevice')).toBe('ok');
  const owner = money;
  const before = await (await owner.api.get('/api/v1/admin/reports')).json();
  const todayBefore = await (await owner.api.get('/api/v1/admin/today')).json();

  // A hotel stay at Fountain (confirmed at once), paid online.
  const b = await guest.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': `rep-${Date.now()}` },
    data: { stay: { checkIn: day(12), checkOut: day(14), adults: 2, childAges: [], rooms: 1 }, guestName: 'Rami Saleh', hotelId: 'fountain', room: 'double', rate: 'flex' },
  });
  expect(b.status(), await b.text()).toBe(201);
  const bj = await b.json();
  await guest.post(`/pay/sandbox/${bj.payment.id}`, { form: { outcome: 'succeeded' }, maxRedirects: 0 });

  const r = await owner.api.get('/api/v1/admin/reports');
  expect(r.status()).toBe(200);
  const after = await r.json();
  const hotels = (x: typeof after) => x.services.find((s: { service: string }) => s.service === 'Hotels');
  expect(hotels(after).bookings).toBe(hotels(before).bookings + 1);
  expect(hotels(after).paid).toBeCloseTo(hotels(before).paid + bj.payment.amount, 2);
  expect(after.way.map((w: { step: string }) => w.step)).toEqual(['Asked for a price or started a booking', 'Started to pay', 'Booked']);
  expect(after.partners.length).toBeGreaterThan(0);
  expect(JSON.stringify(after)).not.toMatch(/Rami|Saleh|@example\.com|\+994/);

  // Today (ADR 0051): the stay counts today, and its money shows for the money team.
  const t = await (await owner.api.get('/api/v1/admin/today')).json();
  expect(t.bookingsToday).toBe(todayBefore.bookingsToday + 1);
  expect(t.perDay).toHaveLength(14);
  expect(t.needs).toEqual([]); // cases and requests are support's work: the server sends none to the money team
  expect(t.money.paidToday).toBeCloseTo(todayBefore.money.paidToday + bj.payment.amount, 2);
  expect(JSON.stringify(t)).not.toMatch(/Rami|Saleh|@example\.com|\+994/);

  const c3 = await browser.newContext();
  const sup = await person(c3, 'report-support@demo-admin.example');
  await sup.signIn();
  expect(await sup.run('addDevice')).toBe('ok');
  expect((await sup.api.get('/api/v1/admin/reports')).status()).toBe(403);
  expect((await guest.get('/api/v1/admin/reports')).status()).toBe(403);
  // Support sees Today without money; a traveller gets nothing.
  const st = await (await sup.api.get('/api/v1/admin/today')).json();
  expect(st.money).toBeNull();
  expect(Array.isArray(st.needs)).toBe(true);
  expect(st.bookingsToday).toBe(t.bookingsToday);
  expect((await guest.get('/api/v1/admin/today')).status()).toBe(403);

  // The panel draws the real reports page for the money person, without a script error.
  const errors: string[] = [];
  money.page.on('pageerror', (e) => errors.push(e.message));
  await money.page.goto('/admin#reports');
  await expect(money.page.getByRole('heading', { level: 1 })).toHaveText('Reports');
  await expect(money.page.getByRole('note')).toContainText('Real numbers');
  await expect(money.page.locator('#main')).toContainText('From a request to a booking');
  // And the real Today page.
  await money.page.goto('/admin#dashboard');
  await expect(money.page.getByRole('heading', { level: 1 })).toHaveText('Today');
  await expect(money.page.getByRole('note')).toContainText('Real bookings, rides and cases of today');
  await expect(money.page.locator('#main')).toContainText('Bookings, the last 14 days');
  await expect(money.page.locator('#main')).not.toContainText('Driver late'); // the design's sample
  expect(errors).toEqual([]);
});
