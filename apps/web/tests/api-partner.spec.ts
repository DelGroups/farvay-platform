import { expect, test, type APIRequestContext } from '@playwright/test';

// A transfer company prices a traveller's request through the partner API, wins it, and sees the booking.
// Another company, a traveller and a stranger are refused; a real company stays closed on a server with sample codes.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.40' } });

const key = () => `partner-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const pickup = () => new Date(Date.now() + 4 * 24 * 3600_000).toISOString();

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
}

test('a company prices a request, the traveller books it, the company sees the booking', async ({ playwright, baseURL }) => {
  const ctx = (ip: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  const traveller = await ctx('198.51.100.41');
  const company = await ctx('198.51.100.42');
  const stranger = await ctx('198.51.100.43');
  const realCo = await ctx('198.51.100.44');

  // Nobody gets in without signing in; a signed-in traveller is not a partner.
  expect((await company.get('/api/v1/partner/me')).status()).toBe(401);
  await signIn(stranger, `stranger-${Date.now()}@example.com`);
  const no = await stranger.get('/api/v1/partner/requests');
  expect(no.status()).toBe(403);
  expect((await no.json()).error.code).toBe('not_a_partner');
  expect((await stranger.get('/api/v1/partner/cars')).status()).toBe(403);
  expect((await stranger.get('/api/v1/partner/team')).status()).toBe(403);
  expect((await stranger.get('/api/v1/partner/reviews')).status()).toBe(403);
  expect((await stranger.get('/api/v1/partner/money')).status()).toBe(403);
  expect((await stranger.post('/api/v1/partner/reviews/any/answer', { headers: { 'Idempotency-Key': key() }, data: { text: 'Thanks' } })).status()).toBe(403);
  expect((await stranger.post('/api/v1/partner/team', { headers: { 'Idempotency-Key': key() }, data: { name: 'Me', email: 'me@example.com', role: 'owner' } })).status()).toBe(403);
  expect((await stranger.delete('/api/v1/partner/cars/demo-car-camry')).status()).toBe(403);
  expect((await stranger.post('/api/v1/partner/bookings/any/ride', { headers: { 'Idempotency-Key': key() }, data: { carId: 'demo-car-camry', driverId: 'demo-driver-elvin' } })).status()).toBe(403);
  expect((await stranger.post('/api/v1/partner/bookings/any/ride/step', { headers: { 'Idempotency-Key': key() }, data: { step: 'on_way' } })).status()).toBe(403);

  // A company marked real does not open on a server that accepts the sample code.
  await signIn(realCo, 'owner@real-check.example');
  const closed = await realCo.get('/api/v1/partner/me');
  expect(closed.status()).toBe(403);
  expect((await closed.json()).error.code).toBe('panel_closed_here');

  // The traveller asks for offers. Seven people never fit a sedan, and luggage above the car's published maximum is refused.
  await signIn(traveller, `rider-${Date.now()}@example.com`);
  const base = { from: 'Baku airport', to: 'City centre', pickupAt: pickup(), car: 'sedan', level: 'comfort' };
  const seven = await traveller.post('/api/v1/transfers/requests', { headers: { 'Idempotency-Key': key() }, data: { ...base, people: 7 } });
  expect(seven.status()).toBe(422);
  expect(await seven.text()).toContain('A Comfort sedan takes up to 4 people');
  const heavy = await traveller.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { ...base, people: 2, luggage: { cabin: 0, medium: 0, large: 2, xl: 1, special: [] } },
  });
  expect(heavy.status()).toBe(422);
  expect(await heavy.text()).toContain('does not fit a Comfort sedan');
  const vanOk = await traveller.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { ...base, car: 'van', level: 'comfort', people: 7, luggage: { cabin: 2, medium: 0, large: 3, xl: 0, special: [{ kind: 'stroller' }] } },
  });
  expect(vanOk.status(), await vanOk.text()).toBe(201);
  const golf = await traveller.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { ...base, people: 1, luggage: { cabin: 0, medium: 0, large: 0, xl: 0, special: [{ kind: 'skis_golf' }] } },
  });
  expect(await golf.text()).toContain('only in an SUV or a van');
  const made = await traveller.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': key() },
    data: { from: 'Baku airport', to: 'City centre', pickupAt: pickup(), car: 'sedan', level: 'comfort', people: 2, luggage: { cabin: 2, medium: 0, large: 1, xl: 0, special: [{ kind: 'stroller' }] } },
  });
  expect(made.status()).toBe(201);
  const { request: req } = await made.json();

  // The company sees it, without the traveller's name or email, and with no Ride2Room numbers in this code.
  await signIn(company, 'owner@demo-partner.example');
  const me = await (await company.get('/api/v1/partner/me')).json();
  expect(me).toMatchObject({ company: { id: 'demo-partner', sample: true }, role: 'owner', rules: {} });
  const open = (await (await company.get('/api/v1/partner/requests')).json()).requests;
  const seen = open.find((r: { id: string }) => r.id === req.id);
  expect(seen).toMatchObject({ from: 'Baku airport', to: 'City centre', level: 'comfort', people: 2, bags: 4, myOffer: null });
  // The driver sees every piece by size before pricing.
  expect(seen.luggage).toEqual({ cabin: 2, medium: 0, large: 1, xl: 0, special: [{ kind: 'stroller' }] });
  expect(JSON.stringify(seen)).not.toMatch(/rider-|customer|email/);

  // A car too old for Comfort is refused; then a price goes out, once.
  const old = await company.post(`/api/v1/partner/requests/${req.id}/offers`, {
    headers: { 'Idempotency-Key': key() },
    data: { total: 30, carModel: 'Toyota Corolla', carYear: 2019, luggageChecked: true },
  });
  expect((await old.json()).error.code).toBe('car_too_old');
  const unchecked = await company.post(`/api/v1/partner/requests/${req.id}/offers`, {
    headers: { 'Idempotency-Key': key() },
    data: { total: 21.5, carModel: 'Toyota Camry', carYear: 2023 },
  });
  expect((await unchecked.json()).error.code).toBe('luggage_not_checked');
  const k = key();
  const sent = await company.post(`/api/v1/partner/requests/${req.id}/offers`, {
    headers: { 'Idempotency-Key': k },
    data: { total: 21.5, carModel: 'Toyota Camry', carYear: 2023, luggageChecked: true },
  });
  expect(sent.status()).toBe(201);
  const { offer } = await sent.json();
  const twice = await company.post(`/api/v1/partner/requests/${req.id}/offers`, {
    headers: { 'Idempotency-Key': key() },
    data: { total: 20, carModel: 'Toyota Camry', carYear: 2023, luggageChecked: true },
  });
  expect((await twice.json()).error.code).toBe('already_offered');

  // The traveller sees it beside the sample companies' prices, holds it and pays.
  await expect
    .poll(async () => (await (await traveller.get(`/api/v1/transfers/requests/${req.id}/offers`)).json()).offers.some((o: { id: string }) => o.id === offer.id))
    .toBe(true);
  const held = await traveller.post(`/api/v1/transfers/offers/${offer.id}/hold`, {
    headers: { 'Idempotency-Key': key() },
    data: { passengerName: 'Sam Rivera', passengerPhone: '+1 202 555 0143' },
  });
  expect(held.status()).toBe(201);
  const { booking } = await held.json();

  // Before payment the company sees no booking and no name.
  const ours = (list: { ref: string }[]) => list.filter((b) => b.ref === booking.ref); // other tests' bookings may be there too
  expect(ours((await (await company.get('/api/v1/partner/bookings')).json()).bookings)).toHaveLength(0);
  const pay = await traveller.post(`/api/v1/bookings/${booking.id}/payment`, { headers: { 'Idempotency-Key': key() } });
  const { continueUrl } = await pay.json();
  await traveller.post(continueUrl, { form: { outcome: 'succeeded' }, maxRedirects: 0 });
  expect((await (await traveller.get(`/api/v1/bookings/${booking.id}`)).json()).booking.status).toBe('paid');

  const won = ours((await (await company.get('/api/v1/partner/bookings')).json()).bookings);
  expect(won).toHaveLength(1);
  expect(won[0]).toMatchObject({ ref: booking.ref, status: 'paid', total: 21.5, passenger: { name: 'Sam Rivera', phone: '+1 202 555 0143' } });
  // Its history, from the events: words only, oldest first.
  const history = (won[0] as unknown as { history: { text: string; by: string }[] }).history;
  expect(history.map((h) => h.text)).toEqual(['Offer sent', 'The traveller chose this offer', 'Paid by the traveller to Ride2Room']);
  expect(history[1]?.by).toBe('traveller');
  expect(JSON.stringify(history)).not.toMatch(/Sam Rivera|0143|@/);
  expect((await (await company.get('/api/v1/partner/offers')).json()).offers.find((o: { id: string }) => o.id === offer.id)).toMatchObject({ status: 'taken' });

  // A taken price cannot be withdrawn; a stranger cannot touch the company's offer either.
  expect((await (await company.post(`/api/v1/partner/offers/${offer.id}/withdraw`, { headers: { 'Idempotency-Key': key() } })).json()).error.code).toBe(
    'offer_not_active',
  );
  expect((await stranger.post(`/api/v1/partner/offers/${offer.id}/withdraw`, { headers: { 'Idempotency-Key': key() } })).status()).toBe(403);
  expect((await traveller.get('/api/v1/partner/bookings')).status()).toBe(403);

  // Automatic prices: only the company's own office; a price a person gave needs no luggage confirmation afterwards.
  expect((await (await playwright.request.newContext({ baseURL })).get('/api/v1/partner/auto-prices')).status()).toBe(401);
  expect((await stranger.get('/api/v1/partner/auto-prices')).status()).toBe(403);
  expect((await traveller.put('/api/v1/partner/auto-prices', { data: {} })).status()).toBe(403);
  const rules = (await (await company.get('/api/v1/partner/auto-prices')).json()).rules;
  expect(rules).toMatchObject({ on: false, hours: expect.any(String) });
  // A company with cars on the server sends its own ready cars, whatever the page sends.
  const own = await company.put('/api/v1/partner/auto-prices', { data: { ...rules, updatedAt: undefined, cars: [{ car: 'sedan', level: 'premium', model: 'Old', year: 2019 }] } });
  expect(own.status()).toBe(200);
  expect((await own.json()).rules.cars.map((c: { model: string }) => c.model)).toEqual(['Toyota Corolla', 'Toyota Camry', 'Mercedes-Benz Vito']);
  const lug = await company.post(`/api/v1/partner/bookings/${booking.id}/luggage`, { headers: { 'Idempotency-Key': key() }, data: { fits: true } });
  expect((await lug.json()).error.code).toBe('nothing_to_confirm');
  expect((await stranger.post(`/api/v1/partner/bookings/${booking.id}/luggage`, { headers: { 'Idempotency-Key': key() }, data: { fits: true } })).status()).toBe(403);
  expect(won[0]).toMatchObject({ luggageToConfirm: false });
});

test('a company asks to join, with no sign-in', async ({ request }) => {
  const bad = await request.post('/api/v1/partner-applications', { data: { service: 'boats', company: 'X', email: 'no' } });
  expect(bad.status()).toBe(422);
  const ok = await request.post('/api/v1/partner-applications', {
    data: { service: 'hotel', company: 'Sample House', email: 'Owner@Sample-House.example', phone: '+994 50 000 00 00', size: '11 to 50 rooms' },
  });
  expect(ok.status()).toBe(201);
  expect(await ok.json()).toMatchObject({ status: 'new' });
});
