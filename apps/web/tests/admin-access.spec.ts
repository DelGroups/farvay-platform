import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// The admin panel's locks, on the server (ADR 0010): email code, then the device; roles on every call;
// backup codes and recovery; the last owner stays; a real owner never opens with the sample code.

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
const code = async (r: { json: () => Promise<{ error?: { code: string } }> }) => (await r.json()).error?.code;

test.beforeEach(({}, info) => test.skip(info.project.name === 'phone', 'server rules: one size is enough'));

test('an owner: code, then device; roles; backup codes; the last owner stays', async ({ browser }) => {
  const ctx = await browser.newContext();
  const owner = await person(ctx, 'laptop@demo-admin.example');
  await owner.signIn();

  // A code alone does not open the panel.
  const closed = await owner.api.get('/api/v1/admin/me');
  expect(closed.status()).toBe(403);
  expect(await closed.json()).toMatchObject({ error: { code: 'device_check_needed', details: { hasDevice: false, canAddDevice: true } } });
  expect(await (await owner.api.get('/api/v1/admin/next')).json()).toEqual({ step: 'add-device' });

  expect(await owner.run('addDevice')).toBe('ok');
  const me = await (await owner.api.get('/api/v1/admin/me')).json();
  expect(me.me).toMatchObject({ email: 'laptop@demo-admin.example', role: 'owner', devices: 1, codesLeft: 0 });
  expect(typeof me.me.rules).toBe('object');

  const codes = await (await owner.api.post('/api/v1/admin/backup-codes')).json();
  expect(codes.codes).toHaveLength(10);
  expect(new Set(codes.codes).size).toBe(10);

  const invited = await owner.api.post('/api/v1/admin/staff', { email: 'helper@demo-admin.example', role: 'support' });
  expect(invited.status()).toBe(201);
  const staff = (await (await owner.api.get('/api/v1/admin/staff')).json()).staff as { id: string; email: string }[];
  expect(staff.map((s) => s.email)).toContain('helper@demo-admin.example');

  // Next day, same computer: the code opens nothing until the device confirms; a device alone opens nothing either.
  await owner.signOut();
  expect(await owner.run('confirmDevice')).toBe('sign_in_required');
  await owner.signIn();
  expect(await code(await owner.api.get('/api/v1/admin/me'))).toBe('device_check_needed');
  expect(await (await owner.api.get('/api/v1/admin/next')).json()).toEqual({ step: 'confirm-device' });
  expect(await owner.run('addDevice')).toBe('device_add_not_allowed');
  expect(await owner.run('confirmDevice')).toBe('ok');
  expect((await owner.api.get('/api/v1/admin/me')).status()).toBe(200);
  await ctx.close();
});

test('a support person cannot manage the team', async ({ browser }) => {
  const ctx = await browser.newContext();
  const owner = await person(ctx, 'roles@demo-admin.example');
  await owner.signIn();
  expect(await owner.run('addDevice')).toBe('ok');
  expect((await owner.api.post('/api/v1/admin/staff', { email: 'support@demo-admin.example', role: 'support' })).status()).toBe(201);

  const ctx2 = await browser.newContext();
  const sup = await person(ctx2, 'support@demo-admin.example');
  await sup.signIn();
  expect(await sup.run('addDevice')).toBe('ok');
  expect((await (await sup.api.get('/api/v1/admin/me')).json()).me.role).toBe('support');
  for (const r of [await sup.api.get('/api/v1/admin/staff'), await sup.api.post('/api/v1/admin/staff', { email: 'x@demo-admin.example', role: 'owner' })]) {
    expect(r.status()).toBe(403);
    expect(await code(r)).toBe('not_allowed');
  }
  // An owner resets the support person's device: their session ends and the device stops working.
  const id = ((await (await owner.api.get('/api/v1/admin/staff')).json()).staff as { id: string; email: string }[]).find(
    (s) => s.email === 'support@demo-admin.example',
  )!.id;
  expect((await owner.api.post(`/api/v1/admin/staff/${id}/reset-device`)).status()).toBe(200);
  expect((await sup.api.get('/api/v1/admin/me')).status()).toBe(401);
  await ctx.close();
  await ctx2.close();
});

test('a lost device: a backup code once, then a new device; old devices stop', async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await person(ctx, 'codes@demo-admin.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  const { codes } = await (await p.api.post('/api/v1/admin/backup-codes')).json();
  await p.signOut();

  await p.newDevice(); // the old phone is gone
  await p.signIn();
  expect(await (await p.api.get('/api/v1/admin/next')).json()).toEqual({ step: 'confirm-device' });
  const wrong = await p.api.post('/api/v1/admin/recover', { code: 'AAAA-BBBB' });
  expect(wrong.status()).toBe(403);
  expect(await code(wrong)).toBe('code_not_right');
  expect(await (await p.api.post('/api/v1/admin/recover', { code: codes[3].toLowerCase() })).json()).toEqual({ step: 'add-device' });
  expect(await code(await p.api.get('/api/v1/admin/me'))).toBe('device_check_needed');
  expect(await p.run('addDevice')).toBe('ok');
  expect((await (await p.api.get('/api/v1/admin/me')).json()).me).toMatchObject({ devices: 1, codesLeft: 9 });

  // The same code never works twice.
  await p.signOut();
  await p.signIn();
  expect(await code(await p.api.post('/api/v1/admin/recover', { code: codes[3] }))).toBe('code_not_right');
  await ctx.close();
});

test('closed doors: a real owner with the sample code, a stranger, a traveller adding a device', async ({ browser }) => {
  const ctx = await browser.newContext();
  const real = await person(ctx, 'first@real-check.example');
  await real.signIn();
  expect(await code(await real.api.get('/api/v1/admin/next'))).toBe('panel_closed_here');
  expect(await code(await real.api.get('/api/v1/admin/me'))).toBe('panel_closed_here');
  expect(await real.run('addDevice')).toBe('panel_closed_here');

  const ctx2 = await browser.newContext();
  const stranger = await person(ctx2, `traveller-${Date.now()}@example.com`);
  await stranger.signIn();
  expect(await code(await stranger.api.get('/api/v1/admin/me'))).toBe('not_staff');
  expect(await stranger.run('addDevice')).toBe('not_staff');
  expect((await stranger.page.request.get('/api/v1/admin/me', { headers: { cookie: '' } })).status()).toBe(401);
  await ctx.close();
  await ctx2.close();
});

test('the server closes the panel when unused or too long, and asks the device again for sensitive steps', async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await person(ctx, 'clock@demo-admin.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  const set = (values: Record<string, number>) => p.page.request.put('/api/v1/admin/rules', { data: { values } });
  const wait = (ms: number) => new Promise((d) => setTimeout(d, ms));
  try {
    // A device check counts for freshMinutes (here about one second) for sensitive steps.
    expect((await set({ 'session.freshMinutes': 0.02 })).status()).toBe(200);
    await wait(1800);
    const stale = await p.api.post('/api/v1/admin/backup-codes');
    expect(stale.status()).toBe(403);
    expect(await code(stale)).toBe('fresh_check_needed');
    expect((await p.api.get('/api/v1/admin/me')).status()).toBe(200); // reading still works
    expect(await p.run('confirmDevice')).toBe('ok');
    expect((await p.api.post('/api/v1/admin/backup-codes')).status()).toBe(201);
    expect((await set({ 'session.freshMinutes': 5, 'session.idleMinutes': 0.03 })).status()).toBe(200);

    // Away for longer than idleMinutes: the server ends the session itself.
    await wait(2500);
    const away = await p.api.get('/api/v1/admin/me');
    expect(away.status()).toBe(401);
    expect(await away.json()).toMatchObject({ error: { code: 'session_ended', details: { reason: 'away' } } });
    expect((await p.api.get('/api/auth/get-session')).status()).toBe(200);
    expect(await (await p.api.get('/api/auth/get-session')).json()).toBeNull();
  } finally {
    // Put the usual values back with a fresh sign-in.
    await p.signIn();
    expect(await p.run('confirmDevice')).toBe('ok');
    expect((await set({ 'session.freshMinutes': 5, 'session.idleMinutes': 30, 'session.maxHours': 12 })).status()).toBe(200);
  }
  // Rules are only for the team.
  expect(await code(await p.page.request.put('/api/v1/admin/rules', { headers: { cookie: '' }, data: { values: { x: 1 } } }))).toBe('sign_in_required');
  await ctx.close();
});

test('the work pages: support reads real requests and bookings, other roles and strangers do not', async ({ browser, playwright, baseURL }) => {
  // A traveller (with a name that tries to be HTML) asks for offers.
  const rider = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${60 + Math.floor(Math.random() * 30)}`, origin: baseURL! } });
  const email = `work-rider-${Date.now()}@example.com`;
  expect((await rider.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  expect((await rider.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
  expect((await rider.patch('/api/v1/me', { data: { name: '<b>Ana</b> Rider' } })).status()).toBe(200);
  const made = await rider.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': `work-${Date.now()}` },
    data: { from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 3 * 86400000).toISOString(), car: 'sedan', level: 'comfort', people: 2 },
  });
  expect(made.status(), await made.text()).toBe(201);
  const ref = (await made.json()).request.ref as string;
  // Nobody who is not on the team reads it.
  expect((await rider.get('/api/v1/admin/work')).status()).toBe(403);
  expect(await code(await rider.get('/api/v1/admin/work', { headers: { cookie: '' } }))).toBe('sign_in_required');

  const ctx = await browser.newContext();
  const owner = await person(ctx, 'work@demo-admin.example');
  await owner.signIn();
  expect(await owner.run('addDevice')).toBe('ok');
  for (const [m, role] of [['work-support@demo-admin.example', 'support'], ['work-money@demo-admin.example', 'money']])
    expect([201, 409]).toContain((await owner.api.post('/api/v1/admin/staff', { email: m, role })).status());

  const ctx2 = await browser.newContext();
  const sup = await person(ctx2, 'work-support@demo-admin.example');
  await sup.signIn();
  expect(await sup.run('addDevice')).toBe('ok');
  const w = await sup.api.get('/api/v1/admin/work');
  expect(w.status()).toBe(200);
  const work = await w.json();
  const mine = work.requests.find((r: { ref: string }) => r.ref === ref);
  expect(mine).toMatchObject({ traveller: '<b>Ana</b> Rider', people: 2, from: 'Baku airport' });
  expect(mine).not.toHaveProperty('email');
  expect(work.partners.length).toBeGreaterThan(0);

  // The page shows the name as text, never as HTML.
  await sup.page.goto('/admin#requests');
  await expect(sup.page.getByRole('heading', { level: 1 })).toHaveText('Requests');
  await expect(sup.page.locator('#main')).toContainText('<b>Ana</b> Rider');
  await expect(sup.page.locator('#main b', { hasText: 'Ana' })).toHaveCount(0);
  await expect(sup.page.getByRole('note')).toContainText('Real requests, bookings and companies');

  // Support reminds a company (once) and gives the request more time (once, by the minutes in the rules).
  const company = work.partners.find((p: { service: string; id: string }) => p.service === 'transfer' && !p.id.startsWith('hotel-')).id;
  const rid = mine.id as string;
  expect(await (await sup.api.post(`/api/v1/admin/requests/${rid}/remind`, { partner: company })).json()).toMatchObject({ reminded: true, already: false });
  expect(await (await sup.api.post(`/api/v1/admin/requests/${rid}/remind`, { partner: company })).json()).toMatchObject({ already: true });
  expect((await sup.api.post(`/api/v1/admin/requests/${rid}/remind`, { partner: 'nobody' })).status()).toBe(404);
  // Two quick presses for another company send one reminder. (The test database answers one query at a time, so this
  // guards the behaviour; the row lock is what makes it hold on the real database.)
  const other = work.partners.find((p: { service: string; id: string }) => p.service === 'transfer' && !p.id.startsWith('hotel-') && p.id !== company);
  expect(other, 'a second transfer company to remind').toBeTruthy();
  const both = await Promise.all([0, 1].map(() => sup.api.post(`/api/v1/admin/requests/${rid}/remind`, { partner: other.id }).then((r) => r.json())));
  expect(both.filter((x: { already: boolean }) => !x.already)).toHaveLength(1);
  expect((await owner.page.request.put('/api/v1/admin/rules', { data: { values: { 'limits.extraMinutes': 30 } } })).status()).toBe(200);
  const more = await sup.api.post(`/api/v1/admin/requests/${rid}/more-time`);
  expect(more.status(), await more.text()).toBe(200);
  expect((await more.json()).minutes).toBe(30);
  expect(await code(await sup.api.post(`/api/v1/admin/requests/${rid}/more-time`))).toBe('already_extended');
  const again = (await (await sup.api.get('/api/v1/admin/work')).json()).requests.find((r: { id: string }) => r.id === rid);
  expect(again).toMatchObject({ reminded: expect.arrayContaining([company]), moreTime: true });

  // On the page: the request shows the reminder as done, and another company's Remind button works.
  await sup.page.goto('/robots.txt');
  await sup.page.goto(`/admin#request-${rid}`);
  await expect(sup.page.getByRole('heading', { level: 1 })).toContainText('Baku airport to City centre');
  const remind = sup.page.getByRole('button', { name: /^Remind / }).first();
  if (await remind.count()) {
    await remind.click();
    await expect(sup.page.locator('#toast, [role=status]').first()).toContainText(/Reminded/);
  }
  await expect(sup.page.getByText('Reminded').first()).toBeVisible();

  // A company applies. Nobody can approve it until the applicant shows the email is theirs (signs in with a code sent to it).
  // Support cannot let it in; an owner can, and its email then opens the partner panel.
  const appEmail = `apply-${Date.now()}@demo-partner.example`;
  const sent = await rider.post('/api/v1/partner-applications', { data: { service: 'transfer', company: 'Test Lane Cars', email: appEmail } });
  expect(sent.status(), await sent.text()).toBe(201);
  expect(await sent.json()).toMatchObject({ emailChecked: false, next: expect.stringContaining('confirm-email') });
  const appId = (await sent.json()).id as string;
  expect(await code(await sup.api.post(`/api/v1/admin/applications/${appId}/approve`))).toBe('not_allowed');
  expect(await code(await sup.api.post(`/api/v1/admin/applications/${appId}/decline`, { reason: 'No' }))).toBe('not_allowed');
  expect(await code(await owner.api.post(`/api/v1/admin/applications/${appId}/approve`))).toBe('email_not_checked');
  const listed = (await (await owner.api.get('/api/v1/admin/work')).json()).applications.find((a: { id: string }) => a.id === appId);
  expect(listed).toMatchObject({ emailChecked: false });
  // Someone signed in with another email cannot confirm it, and gets the same answer as for a missing application.
  expect(await code(await rider.post(`/api/v1/partner-applications/${appId}/confirm-email`))).toBe('application_not_found');
  const stranger = await playwright.request.newContext({ baseURL });
  expect((await stranger.post(`/api/v1/partner-applications/${appId}/confirm-email`)).status()).toBe(401);
  await stranger.dispose();
  const newCo = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${100 + Math.floor(Math.random() * 50)}`, origin: baseURL! } });
  expect((await newCo.post('/api/auth/email-otp/send-verification-otp', { data: { email: appEmail, type: 'sign-in' } })).status()).toBe(200);
  expect((await newCo.post('/api/auth/sign-in/email-otp', { data: { email: appEmail, otp: '123456' } })).status()).toBe(200);
  expect(await (await newCo.post(`/api/v1/partner-applications/${appId}/confirm-email`)).json()).toMatchObject({ emailChecked: true });
  const ok = await owner.api.post(`/api/v1/admin/applications/${appId}/approve`);
  expect(ok.status(), await ok.text()).toBe(200);
  expect(await code(await owner.api.post(`/api/v1/admin/applications/${appId}/approve`))).toBe('already_decided');
  const co = await newCo.get('/api/v1/partner/me');
  expect(co.status(), await co.text()).toBe(200);
  expect(JSON.stringify(await co.json())).toContain('Test Lane Cars');
  // Another application gets a no, with a reason (it is never emailed to an address nobody confirmed).
  const second = await rider.post('/api/v1/partner-applications', { data: { service: 'hotel', company: 'Nope Hotel', email: `nope-${Date.now()}@demo-partner.example` } });
  const secondId = (await second.json()).id as string;
  expect((await owner.api.post(`/api/v1/admin/applications/${secondId}/decline`, { reason: 'We have enough for now' })).status()).toBe(200);
  expect(await code(await owner.api.post(`/api/v1/admin/applications/${secondId}/approve`))).toBe('already_decided');
  // Applying while signed in with the same email confirms it at once. The same email still cannot own a second company.
  const dup = await newCo.post('/api/v1/partner-applications', { data: { service: 'transfer', company: 'Twice Cars', email: appEmail } });
  expect(await dup.json()).toMatchObject({ emailChecked: true });
  expect(await code(await owner.api.post(`/api/v1/admin/applications/${(await dup.json()).id}/approve`))).toBe('email_on_other_company');
  await newCo.dispose();

  // The money role does not read travellers' requests.
  const ctx3 = await browser.newContext();
  const money = await person(ctx3, 'work-money@demo-admin.example');
  await money.signIn();
  expect(await money.run('addDevice')).toBe('ok');
  const no = await money.api.get('/api/v1/admin/work');
  expect(no.status()).toBe(403);
  expect(await code(no)).toBe('not_allowed');

  // Money: owners and the money team read card payments and refunds; support and travellers do not.
  const fixed = await rider.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': `work-fixed-${Date.now()}` },
    data: { from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 3 * 86400000).toISOString(), car: 'sedan', level: 'economy', people: 1, mode: 'fixed' },
  });
  const { offers: fx } = await fixed.json();
  const { booking: fb } = await (await rider.post(`/api/v1/transfers/offers/${fx[0].id}/hold`, { headers: { 'Idempotency-Key': `h-${Date.now()}` }, data: {} })).json();
  const fp = await (await rider.post(`/api/v1/bookings/${fb.id}/payment`, { headers: { 'Idempotency-Key': `p-${Date.now()}` } })).json();
  await rider.post(`/pay/sandbox/${fp.payment.id}`, { form: { outcome: 'succeeded' }, maxRedirects: 0 });
  await rider.post(`/api/v1/bookings/${fb.id}/cancel`, { headers: { 'Idempotency-Key': `c-${Date.now()}` } });
  const m = await money.api.get('/api/v1/admin/money');
  expect(m.status(), await m.text()).toBe(200);
  const mm = await m.json();
  expect(mm.payments.find((x: { ref: string }) => x.ref === fb.ref)).toMatchObject({ service: 'transfer', traveller: '<b>Ana</b> Rider', status: 'refunded' });
  expect(mm.refunds.find((x: { ref: string }) => x.ref === fb.ref)).toMatchObject({ amount: fb.total ?? expect.any(Number), why: expect.any(String) });
  expect(JSON.stringify(mm)).not.toMatch(/@example\.com|\+994/);
  expect((await owner.api.get('/api/v1/admin/money')).status()).toBe(200);
  expect(await code(await sup.api.get('/api/v1/admin/money'))).toBe('not_allowed');
  expect((await rider.get('/api/v1/admin/money')).status()).toBe(403);
  // On the page the name is text, never HTML.
  await money.page.goto('/admin#payments');
  await expect(money.page.getByRole('heading', { level: 1 })).toHaveText('Payments');
  await expect(money.page.locator('#main')).toContainText(fb.ref);
  await expect(money.page.locator('#main b', { hasText: 'Ana' })).toHaveCount(0);
  await expect(money.page.getByRole('note')).toContainText('Real payments and refunds');
  await Promise.all([ctx.close(), ctx2.close(), ctx3.close(), rider.dispose()]);
});

// Runs last in this file: it takes the other test owners off the team.
test('the background check does not keep an unused panel open', async ({ browser }) => {
  test.setTimeout(90000);
  const ctx = await browser.newContext();
  const p = await person(ctx, 'quiet@demo-admin.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  const set = (values: Record<string, number>) => p.page.request.put('/api/v1/admin/rules', { data: { values } });
  const wait = (ms: number) => new Promise((d) => setTimeout(d, ms));
  try {
    expect((await set({ 'session.idleMinutes': 0.6 })).status()).toBe(200); // 36 seconds
    // The rules call above was the last use. The page's minute check only asks; it never counts as use.
    await wait(25000);
    expect((await p.api.get('/api/v1/admin/session')).status()).toBe(200);
    await wait(14000);
    const gone = await p.api.get('/api/v1/admin/session');
    expect(gone.status()).toBe(401);
    expect(await gone.json()).toMatchObject({ error: { code: 'session_ended', details: { reason: 'away' } } });
  } finally {
    await p.signIn();
    expect(await p.run('confirmDevice')).toBe('ok');
    expect((await set({ 'session.idleMinutes': 30 })).status()).toBe(200);
  }
  await ctx.close();
});

test('an email code alone cannot remove the devices and add a new one', async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await person(ctx, 'probe@demo-check.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  expect(await p.signOut()).toBe(200);

  // Someone with the email code but not the device:
  await p.newDevice();
  await p.signIn();
  const list = await p.page.request.get('/api/auth/passkey/list-user-passkeys');
  expect(list.status()).toBe(403);
  const del = await p.page.request.post('/api/auth/passkey/delete-passkey', { data: { id: 'any' } });
  expect(del.status()).toBe(403);
  const ren = await p.page.request.post('/api/auth/passkey/update-passkey', { data: { id: 'any', name: 'x' } });
  expect(ren.status()).toBe(403);
  expect(await p.run('addDevice')).toBe('device_add_not_allowed');
  expect((await (await p.api.get('/api/v1/admin/next')).json()).step).toBe('confirm-device');
  expect(await code(await p.api.get('/api/v1/admin/me'))).toBe('device_check_needed');
  await ctx.close();
});

test('a test team sees and changes only test people', async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await person(ctx, 'fence@demo-check.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  const staff = (await (await p.api.get('/api/v1/admin/staff')).json()).staff as { id: string; email: string }[];
  expect(staff.length).toBeGreaterThan(0);
  expect(staff.map((s) => s.email)).not.toContain('first@real-check.example');
  // The real first owner cannot be touched by a test owner, even by id.
  expect((await p.api.patch('/api/v1/admin/staff/first-owner', { role: 'support' })).status()).toBe(404);
  expect((await p.api.post('/api/v1/admin/staff/first-owner/reset-device')).status()).toBe(404);
  await ctx.close();
});

// Last: it removes every other test owner.
test('the last owner can never be lowered or removed', async ({ browser }) => {
  const ctx = await browser.newContext();
  const owner = await person(ctx, 'limits@demo-admin.example');
  await owner.signIn();
  expect(await owner.run('addDevice')).toBe('ok');
  const staff = (await (await owner.api.get('/api/v1/admin/staff')).json()).staff as { id: string; email: string; role: string }[];
  const self = staff.find((s) => s.email === 'limits@demo-admin.example');
  for (const s of staff.filter((x) => x.role === 'owner' && x.id !== self!.id))
    expect((await owner.page.request.delete(`/api/v1/admin/staff/${s.id}`)).status()).toBe(200);
  const lower = await owner.api.patch(`/api/v1/admin/staff/${self!.id}`, { role: 'support' });
  expect(lower.status()).toBe(409);
  expect(await code(lower)).toBe('last_owner');
  expect(await code(await owner.page.request.delete(`/api/v1/admin/staff/${self!.id}`))).toBe('last_owner');
  await ctx.close();
});
