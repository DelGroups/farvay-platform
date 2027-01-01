import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { CaseInput } from '@/server/support/service';

// "Something is wrong" (ADR 0016): a traveller opens a case about their own booking; the team answers and closes it in
// the admin panel. Another traveller, a partner and a team member without the support role are refused.

type Device = { addDevice: (n?: string) => Promise<unknown>; confirmDevice: () => Promise<unknown> };
declare global {
  interface Window {
    farvayDevice: Device;
  }
}

// A fresh address range each run: sign-in tries are limited per address, and a local test server may be reused.
let ip = 1 + Math.floor(Math.random() * 200);
async function person(context: BrowserContext, email: string) {
  const origin = new URL(test.info().project.use.baseURL ?? 'http://localhost:3100').origin;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `203.0.113.${ip++ % 250}`, origin });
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
const key = () => `case-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

test.beforeEach(({}, info) => test.skip(info.project.name === 'phone', 'server rules: one size is enough'));

test('a traveller reports a problem and the support team answers and closes it', async ({ browser, playwright, baseURL }) => {
  const ctx = (ipx: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ipx, origin: baseURL! } });
  const guest = await ctx('198.51.100.111');
  const other = await ctx('198.51.100.112');
  const signIn = async (r: typeof guest, email: string) => {
    expect((await r.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
    expect((await r.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
  };
  await signIn(guest, `case-guest-${Date.now()}@example.com`);
  await signIn(other, `case-other-${Date.now()}@example.com`);
  expect((await guest.patch('/api/v1/me', { data: { name: 'Lea <i>Martin</i>' } })).status()).toBe(200);

  const stay = { checkIn: day(0), checkOut: day(2), adults: 2, childAges: [] as number[], rooms: 1 };
  const b = await guest.post('/api/v1/hotels/bookings', { headers: { 'Idempotency-Key': key() }, data: { stay, guestName: 'Lea Martin', hotelId: 'fountain', room: 'double', rate: 'flex' } });
  expect(b.status(), await b.text()).toBe(201);
  const hotelId = (await b.json()).booking.id;

  const open = (r: typeof guest, data: Record<string, unknown>) => r.post('/api/v1/support/cases', { headers: { 'Idempotency-Key': key() }, data });
  // Only about one's own booking, with a reason from that booking's list, in a few words.
  expect((await open(other, { about: { kind: 'hotel', id: hotelId }, why: 'noroom', text: 'There was no room for us.' })).status()).toBe(404);
  expect((await open(guest, { about: { kind: 'hotel', id: hotelId }, why: 'late', text: 'There was no room for us.' })).status()).toBe(422);
  expect((await open(guest, { about: { kind: 'hotel', id: hotelId }, why: 'noroom', text: 'no' })).status()).toBe(422);
  const c = await open(guest, { about: { kind: 'hotel', id: hotelId }, why: 'noroom', wish: 'refund', text: 'The desk says there is no room for us tonight.' });
  expect(c.status(), await c.text()).toBe(201);
  const kase = (await c.json()).case;
  expect(kase).toMatchObject({ status: 'open', urgent: true, why: 'noroom', wish: 'refund' });
  expect(kase.ref).toMatch(/^RC-/);
  expect((await other.get(`/api/v1/support/cases/${kase.id}`)).status()).toBe(404);
  expect((await other.post(`/api/v1/support/cases/${kase.id}/messages`, { headers: { 'Idempotency-Key': key() }, data: { text: 'Not my case at all' } })).status()).toBe(404);

  // A traveller and a partner are not the team.
  expect((await guest.get('/api/v1/admin/support')).status()).toBe(403);
  const partner = await ctx('198.51.100.113');
  await signIn(partner, 'owner@demo-partner.example');
  expect((await partner.get('/api/v1/admin/support')).status()).toBe(403);

  // Test team members (set up with their roles, ADMIN_DEMO_EMAIL); money does not see support.
  const c2 = await browser.newContext();
  const money = await person(c2, 'case-money@demo-admin.example');
  await money.signIn();
  expect(await money.run('addDevice')).toBe('ok');
  expect((await money.api.get('/api/v1/admin/support')).status()).toBe(403);

  const c3 = await browser.newContext();
  const sup = await person(c3, 'case-support@demo-admin.example');
  await sup.signIn();
  expect(await sup.run('addDevice')).toBe('ok');
  const list = (await (await sup.api.get('/api/v1/admin/support')).json()).cases;
  const mine = list.find((x: { id: string }) => x.id === kase.id);
  expect(mine).toMatchObject({ traveller: 'Lea <i>Martin</i>', why: 'There is no room for me', wish: 'Money back', urgent: true });
  expect(mine.messages).toEqual([expect.objectContaining({ from: 'traveller', text: 'The desk says there is no room for us tonight.' })]);
  expect(JSON.stringify(mine)).not.toMatch(/@example\.com/);

  // The answer reaches the traveller, signed by the team, not the person.
  const rep = await sup.api.post(`/api/v1/admin/support/${kase.id}/reply`, { text: 'We are calling the hotel now and will find you a room.' });
  expect(rep.status(), await rep.text()).toBe(200);
  const seen = (await (await guest.get(`/api/v1/support/cases/${kase.id}`)).json()).case;
  expect(seen.status).toBe('answered');
  expect(seen.messages.map((m: { from: string }) => m.from)).toEqual(['you', 'support']);
  expect(JSON.stringify(seen)).not.toContain('case-support');

  // The traveller adds a line; the team closes it; nothing more can be added.
  expect((await guest.post(`/api/v1/support/cases/${kase.id}/messages`, { headers: { 'Idempotency-Key': key() }, data: { text: 'Thank you, we are waiting.' } })).status()).toBe(200);
  expect((await sup.api.post(`/api/v1/admin/support/${kase.id}/close`)).status()).toBe(200);
  expect((await (await sup.api.get('/api/v1/admin/support')).json()).cases.some((x: { id: string }) => x.id === kase.id)).toBe(false);
  expect((await guest.post(`/api/v1/support/cases/${kase.id}/messages`, { headers: { 'Idempotency-Key': key() }, data: { text: 'One more thing here' } })).status()).toBe(409);
  expect((await sup.api.post(`/api/v1/admin/support/${kase.id}/reply`, { text: 'A late answer, refused.' })).status()).toBe(409);
  // The traveller's copy of their data holds the case and its words.
  const copy = await (await guest.get('/api/v1/me/export')).json();
  const inCopy = copy.supportCases.find((x: { id: string }) => x.id === kase.id);
  expect(inCopy.messages.map((m: { text: string }) => m.text)).toContain('The desk says there is no room for us tonight.');
});

test('the account page sends "Something is wrong" as a real case', async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': '198.51.100.114' });
  const email = `case-page-${Date.now()}@example.com`;
  expect((await page.request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  expect((await page.request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
  const stay = { checkIn: day(1), checkOut: day(3), adults: 2, childAges: [] as number[], rooms: 1 };
  const b = await page.request.post('/api/v1/hotels/bookings', { headers: { 'Idempotency-Key': key() }, data: { stay, guestName: 'Ben Ito', hotelId: 'fountain', room: 'double', rate: 'flex' } });
  expect(b.status()).toBe(201);
  await page.goto('/account#problem');
  await expect(page.locator('#problem')).toContainText('Fountain Street Hotel');
  await page.getByRole('radio', { name: 'The room is not as shown' }).check();
  await page.getByLabel('Tell us what happened').fill('The room has no window, the photos showed a big one.');
  await page.getByRole('radio', { name: 'Money back' }).check();
  await page.locator('#f28 button[type=submit]').click();
  await expect(page.locator('#problem-sent .sub')).toHaveText(/Case RC-/);
  const [c] = (await (await page.request.get('/api/v1/support/cases')).json()).cases;
  expect(c).toMatchObject({ about: { kind: 'hotel' }, why: 'room', wish: 'refund', status: 'open' });
  // Back on the form, the case is listed with the traveller's words, and they can add to it there.
  await page.evaluate(() => (location.hash = 'problem'));
  await expect(page.locator('#cases28')).toContainText(`Case ${c.ref}`);
  await page.locator('#cases28 summary').first().click();
  await page.getByLabel(`Add to case ${c.ref}`).fill('Also the air conditioning is broken.');
  await page.getByLabel(`Add to case ${c.ref}`).press('Enter');
  await expect(page.locator('#cases28')).toContainText('Also the air conditioning is broken.');
});

test('the form’s reasons and wishes are public, in the page’s words, and a case takes them', async ({ request }) => {
  const res = await request.get('/api/v1/support/reasons');
  expect(res.status()).toBe(200);
  const r = await res.json();
  expect(r.transfer).toContainEqual({ id: 'late', text: 'The driver is late' });
  expect(r.hotel).toContainEqual({ id: 'noroom', text: 'There is no room for me' });
  expect(r.ticket).toContainEqual({ id: 'code', text: 'The code did not work' });
  expect(r.wishes).toEqual([
    { id: 'fix', text: 'Fix it' },
    { id: 'refund', text: 'Money back' },
    { id: 'know', text: 'I only want you to know' },
  ]);
  for (const w of r.wishes) expect(CaseInput.shape.wish.safeParse(w.id).success, w.id).toBe(true);
});
