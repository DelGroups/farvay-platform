import { expect, test } from '@playwright/test';
import sharp from 'sharp';

// The approved admin panel on the site (ADR 0010): only the sign-in shows until the server says who you are;
// a new team member adds this device, lands on "Your security" and makes backup codes; a stranger stays out.
test('a new team member signs in, adds this device and makes backup codes', async ({ page, context, playwright }, info) => {
  const origin = new URL(info.project.use.baseURL ?? 'http://localhost:3100').origin;
  // Email codes are limited to 3 sends a minute per address, and this test sends three. It keeps its own range
  // (admin-access uses 203.0.113.x), laptop and phone apart, and moves to a fresh address before the third send.
  const half = info.project.name === 'phone' ? 125 : 0;
  const address = () => `192.0.2.${1 + half + Math.floor(Math.random() * 124)}`;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': address(), origin });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });

  // A traveller reports a problem first, so the support page has a real case to answer.
  const traveller = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${120 + (half ? 1 : 0)}`, origin } });
  const temail = `admin-page-case-${info.project.name}-${Date.now()}@example.com`;
  await traveller.post('/api/auth/email-otp/send-verification-otp', { data: { email: temail, type: 'sign-in' } });
  expect((await traveller.post('/api/auth/sign-in/email-otp', { data: { email: temail, otp: '123456' } })).status()).toBe(200);
  const d = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const hb = await traveller.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': `ap-${Date.now()}-${info.project.name}` },
    data: { stay: { checkIn: d(9), checkOut: d(10), adults: 1, childAges: [], rooms: 1 }, guestName: 'Noor Ali', hotelId: 'fountain', room: 'double', rate: 'flex' },
  });
  expect(hb.status(), await hb.text()).toBe(201);
  const said = `Noise all night ${info.project.name} ${Date.now()}`;
  const kase = await traveller.post('/api/v1/support/cases', {
    headers: { 'Idempotency-Key': `apc-${Date.now()}-${info.project.name}` },
    data: { about: { kind: 'hotel', id: (await hb.json()).booking.id }, why: 'noise', text: said },
  });
  expect(kase.status(), await kase.text()).toBe(201);
  const caseId = (await kase.json()).case.id;

  // A company sends the photos of a new car, so the team has a real car to check.
  const partner = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${130 + (half ? 1 : 0)}`, origin } });
  await partner.post('/api/auth/email-otp/send-verification-otp', { data: { email: `${info.project.name}@demo-partner.example`, type: 'sign-in' } });
  expect((await partner.post('/api/auth/sign-in/email-otp', { data: { email: `${info.project.name}@demo-partner.example`, otp: '123456' } })).status()).toBe(200);
  const model = `Kia K5, grey ${info.project.name} ${Date.now() % 100000}`;
  const newCar = await partner.post('/api/v1/partner/cars', {
    headers: { 'Idempotency-Key': `apcar-${Date.now()}-${info.project.name}` },
    data: { model, plate: `55-AP-${String(Date.now()).slice(-3)}`, year: 2024, car: 'sedan', level: 'comfort' },
  });
  expect(newCar.status(), await newCar.text()).toBe(201);
  const carId = (await newCar.json()).car.id;
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 90, g: 110, b: 140 } } }).jpeg().toBuffer();
  const send = async (shot: number) => {
    const r = await partner.post(`/api/v1/partner/cars/${carId}/photos`, { multipart: { shot: String(shot), photo: { name: 'p.jpg', mimeType: 'image/jpeg', buffer: jpg } } });
    expect(r.status(), await r.text()).toBe(201);
  };
  for (const shot of [0, 1, 2, 3, 4, 5, 6, 7, 9]) await send(shot);

  // A work page asked for directly shows the sign-in instead, and the page is kept out of search.
  const res = await page.goto('/admin#settings--people');
  expect(res?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page).toHaveURL(/#signin$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin sign in');
  expect(await page.content()).not.toContain('rules.sample');

  // A stranger gets a code like anyone (the page never says who is on the team) but the panel stays shut.
  await page.getByLabel('Work email').fill(`stranger-${info.project.name}@example.com`);
  await page.getByLabel('Work email').press('Enter');
  await expect(page).toHaveURL(/#code$/);
  await page.getByLabel('Code from the email').pressSequentially('123456');
  await expect(page.locator('#e-code')).toHaveText(/cannot open the admin panel/);

  // A team member: email, code, then this device.
  await page.goto('/admin#signin');
  await page.getByLabel('Work email').fill(`page-${info.project.name}@demo-page.example`);
  await page.getByLabel('Work email').press('Enter');
  await page.getByLabel('Code from the email').pressSequentially('123456');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome to the team');
  await page.getByRole('button', { name: 'Add this device' }).click();
  await expect(page).toHaveURL(/#security$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your security');
  await expect(page.locator('.sample-note')).toHaveCount(0); // this page is real

  // Ten backup codes, made on the server and shown once.
  await page.getByRole('button', { name: 'Make new codes' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make new codes' }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Your ten backup codes');
  await expect(page.locator('.bc9 li')).toHaveCount(10);
  const first = await page.locator('.bc9 li').first().textContent();
  expect(first).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  expect(first).not.toBe('K7QF-2MXD'); // not the design's sample
  await page.getByRole('dialog').getByRole('button', { name: 'I saved them' }).click();

  // The panel opens its work pages now, and the server agrees about who this is.
  await page.goto('/admin#dashboard');
  await expect(page).toHaveURL(/#dashboard$/);
  // Today is real (ADR 0051); work pages not yet connected say so, so nobody acts on made-up bookings.
  await expect(page.getByRole('note')).toContainText('Real bookings, rides and cases of today');
  await page.goto('/admin#live');
  await expect(page.getByRole('note')).toContainText('Sample data');
  const me = await page.evaluate(() => fetch('/api/v1/admin/me').then((r) => r.json()));
  expect(me.me).toMatchObject({ role: 'support', codesLeft: 10, devices: 1 });
  // Every page a support person can open draws without a script error, with real companies and bookings in it.
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const h of ['requests', 'requests--none', 'bookings', 'bookings--today', 'partners', 'partners--new', 'partners--cars', 'live', 'support', 'reported', 'dashboard']) {
    await page.evaluate((x) => (location.hash = x), h);
    await expect(page).toHaveURL(new RegExp(`#${h}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.evaluate(() => (location.hash = 'partners'));
  await page.locator('#main table a').first().click();
  await expect(page).toHaveURL(/#partner-/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The traveller's case is on the support page, and the answer typed there reaches the traveller.
  await page.evaluate((x) => (location.hash = x), `ticket-${caseId}`);
  await expect(page.locator('#main')).toContainText(said);
  await expect(page.getByRole('note')).toContainText('Real cases from travellers');
  await page.getByLabel('Your answer').fill('We are sorry. We asked the hotel for a quieter room tonight.');
  await page.getByLabel('Your answer').press('Enter');
  await expect.poll(async () => (await (await traveller.get(`/api/v1/support/cases/${caseId}`)).json()).case.status).toBe('answered');
  // Car photos: the team asks for one again, the company sends it, and the team marks the car ready.
  await page.evaluate(() => (location.hash = 'partners--cars'));
  await page.getByRole('link', { name: model }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(model);
  await expect(page.getByRole('img', { name: `Boot of ${model}` })).toBeVisible();
  await expect.poll(() => page.getByRole('img', { name: `Car papers of ${model}` }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.locator('li', { hasText: 'Boot' }).getByRole('button', { name: 'Ask again' }).click();
  await page.getByLabel('What to change (the company sees this)').fill('Open the boot, with one large suitcase inside.');
  await page.getByRole('dialog').getByRole('button', { name: 'Ask again' }).click();
  await expect(page.locator('#main')).toContainText('Our note: Open the boot');
  const seen = await (await partner.get(`/api/v1/partner/cars/${carId}/photos`)).json();
  expect(seen.shots[6].photo).toMatchObject({ state: 'take_again', note: 'Open the boot, with one large suitcase inside.' });
  await send(6);
  await page.evaluate(() => (location.hash = 'partners--cars'));
  await page.getByRole('link', { name: model }).click();
  await page.getByRole('button', { name: 'The car is ready' }).click();
  await expect.poll(async () => (await (await partner.get(`/api/v1/partner/cars/${carId}/photos`)).json()).status).toBe('ready');
  await partner.delete(`/api/v1/partner/cars/${carId}`, { headers: { 'Idempotency-Key': `apdel-${Date.now()}` } });
  expect(errors).toEqual([]);
  // A support person sees their own work, not the money or people pages.
  await expect(page.locator('#nav')).toContainText('Bookings');
  await expect(page.locator('#nav')).not.toContainText('Payouts');

  // Next time: email, code, and the device already added.
  await page.evaluate(() => fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }));
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': address(), origin });
  await page.goto('/robots.txt'); // a fresh page load, not a jump inside the panel
  await page.goto('/admin#bookings');
  await expect(page).toHaveURL(/#signin$/);
  await page.getByLabel('Work email').fill(`page-${info.project.name}@demo-page.example`);
  await page.getByLabel('Work email').press('Enter');
  await page.getByLabel('Code from the email').pressSequentially('123456');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Is it you?');
  await page.getByRole('button', { name: 'Confirm on this device' }).click();
  await expect(page).toHaveURL(/#bookings$/);
  await expect(page.locator('.sample-note')).toBeVisible();
});
