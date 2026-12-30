import { expect, test, type APIRequestContext } from '@playwright/test';

// An AI agent books a transfer through the public API only (agent-friendly SOP §3),
// and another customer cannot see or touch that booking (access control rule).
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');
// A visitor address of its own: sign-in tries are limited per address, and the page tests sign in too.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.9' } });

const key = () => `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const pickup = () => new Date(Date.now() + 3 * 24 * 3600_000).toISOString();

async function signIn(request: APIRequestContext, email: string) {
  const send = await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  expect(send.status(), await send.text()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
  return res.headers()['set-auth-token'];
}

test('an agent asks for offers, holds one, pays on the payment page and cancels', async ({ request, playwright, baseURL }) => {
  // nothing works without signing in, and the answer says how
  const anon = await request.post('/api/v1/transfers/requests', { data: {} });
  expect(anon.status()).toBe(401);
  expect((await anon.json()).error.code).toBe('sign_in_required');

  await signIn(request, 'traveller@example.com');

  const bad = await request.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { from: 'Baku airport', to: 'Fairmont Baku', pickupAt: pickup(), car: 'sedan', people: 5 },
  });
  expect(bad.status()).toBe(422);
  expect((await bad.json()).error.details[0].field).toBe('people');

  const k = key();
  const input = { from: 'Heydar Aliyev Airport (GYD)', to: 'City centre', pickupAt: pickup(), car: 'sedan', level: 'economy', people: 2, flight: 'tk 336' };
  const created = await request.post('/api/v1/transfers/requests', { headers: { 'Idempotency-Key': k }, data: input });
  expect(created.status()).toBe(201);
  const { request: req } = await created.json();
  expect(req.flight).toBe('TK336');
  // the same key again gives the same request, not a second one
  const again = await request.post('/api/v1/transfers/requests', { headers: { 'Idempotency-Key': k }, data: input });
  expect((await again.json()).request.id).toBe(req.id);

  // offers arrive over time
  await expect
    .poll(async () => (await (await request.get(`/api/v1/transfers/requests/${req.id}/offers`)).json()).offers.length, { timeout: 15_000 })
    .toBe(4);
  const { offers, stillComing } = await (await request.get(`/api/v1/transfers/requests/${req.id}/offers`)).json();
  expect(stillComing).toBe(false);
  expect(offers[0]).toMatchObject({ currency: 'AZN', priceIsFor: 'whole car, all fees included', company: { sample: true } });
  expect(offers.map((o: { total: number }) => o.total)).toEqual([24, 26, 35, 42]);
  const caspian = offers.find((o: { company: { name: string } }) => o.company.name === 'Caspian Line');

  const held = await request.post(`/api/v1/transfers/offers/${caspian.id}/hold`, {
    headers: { 'Idempotency-Key': key() },
    data: { passengerName: 'Alex Morgan', passengerPhone: '+44 7700 900123' },
  });
  expect(held.status()).toBe(201);
  const { booking } = await held.json();
  expect(booking).toMatchObject({ status: 'held', total: 26, currency: 'AZN' });

  const pay = await request.post(`/api/v1/bookings/${booking.id}/payment`, { headers: { 'Idempotency-Key': key() } });
  expect(pay.status()).toBe(201);
  const { continueUrl } = await pay.json();
  expect(continueUrl).toContain('/pay/sandbox/');

  // the owner pays on the payment page in a browser, signed in with the same email
  const browser = await playwright.chromium.launch();
  const ctx = await browser.newContext({ baseURL, storageState: await request.storageState() });
  const page = await ctx.newPage();
  await page.goto(continueUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Pay for booking FV-/);
  await expect(page.getByText('26 AZN')).toBeVisible();
  await page.getByRole('button', { name: 'The payment goes through' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paid');
  await browser.close();

  const paid = await (await request.get(`/api/v1/bookings/${booking.id}`)).json();
  expect(paid.booking.status).toBe('paid');
  expect(paid.request.status).toBe('booked');

  const cancel = await request.post(`/api/v1/bookings/${booking.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(await cancel.json()).toMatchObject({ booking: { status: 'cancelled' }, refund: 26, currency: 'AZN' });
});

test('a fixed price is booked at once, and another customer cannot see it', async ({ request, playwright, baseURL }) => {
  await signIn(request, 'first@example.com');
  const created = await request.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { from: 'Baku airport', to: 'City centre', pickupAt: pickup(), car: 'van', level: 'premium', people: 6, mode: 'fixed' },
  });
  expect(created.status()).toBe(201);
  const { request: req, offers } = await created.json();
  expect(offers).toHaveLength(1);
  expect(offers[0].total).toBe(79); // same as the page and /api/v1/transfers/prices
  const { booking } = await (await request.post(`/api/v1/transfers/offers/${offers[0].id}/hold`, { headers: { 'Idempotency-Key': key() }, data: {} })).json();

  // a second customer, as an agent with a bearer token
  const other = await playwright.request.newContext({ baseURL });
  const token = await signIn(other, 'second@example.com');
  expect(token).toBeTruthy();
  const auth = { Authorization: `Bearer ${token}` };
  const bare = await playwright.request.newContext({ baseURL, extraHTTPHeaders: auth });
  expect((await bare.get('/api/v1/bookings')).status()).toBe(200);
  expect((await (await bare.get('/api/v1/bookings')).json()).bookings).toEqual([]);
  for (const [method, url] of [
    ['get', `/api/v1/transfers/requests/${req.id}`],
    ['get', `/api/v1/transfers/requests/${req.id}/offers`],
    ['get', `/api/v1/bookings/${booking.id}`],
    ['post', `/api/v1/bookings/${booking.id}/cancel`],
    ['post', `/api/v1/bookings/${booking.id}/payment`],
    ['post', `/api/v1/transfers/offers/${offers[0].id}/hold`],
    ['get', `/api/v1/bookings/${booking.id}/review`],
  ] as const) {
    const res = await bare[method](url, { headers: { 'Idempotency-Key': key() }, data: {} });
    expect(res.status(), `${method} ${url}`).toBe(404);
  }
  expect((await bare.post(`/api/v1/bookings/${booking.id}/review`, { headers: { 'Idempotency-Key': key() }, data: { stars: 5 } })).status()).toBe(404);
  await other.dispose();
  await bare.dispose();

  const mine = await (await request.get(`/api/v1/bookings/${booking.id}`)).json();
  expect(mine.booking.status).toBe('held');
});

test('a hold cancelled before the money comes stays cancelled, and that money goes back', async ({ playwright, baseURL }) => {
  // its own visitor address: sign-in tries are limited per address
  const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.12' } });
  await signIn(request, 'late-payer@example.com');
  const created = await request.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { from: 'Baku airport', to: 'City centre', pickupAt: pickup(), car: 'sedan', level: 'economy', people: 1, mode: 'fixed' },
  });
  const { offers } = await created.json();
  const { booking } = await (await request.post(`/api/v1/transfers/offers/${offers[0].id}/hold`, { headers: { 'Idempotency-Key': key() }, data: {} })).json();
  const pay = await (await request.post(`/api/v1/bookings/${booking.id}/payment`, { headers: { 'Idempotency-Key': key() } })).json();
  const cancel = await request.post(`/api/v1/bookings/${booking.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(cancel.status()).toBe(200);
  // the payment page still answers "succeeded" after the cancel
  await request.post(`/pay/sandbox/${pay.payment.id}`, { form: { outcome: 'succeeded' }, maxRedirects: 0 });
  const after = await (await request.get(`/api/v1/bookings/${booking.id}`)).json();
  expect(after.booking.status).toBe('cancelled');
  expect(await (await request.get(`/pay/sandbox/${pay.payment.id}`)).text()).toContain('Paid back');
  await request.dispose();
});
