import { expect, test, type APIRequestContext } from '@playwright/test';

// An AI agent books hotels through the public API only, by the approved hotel rules,
// and another customer cannot see those bookings.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.20' } });

const key = () => `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const stay = { checkIn: day(20), checkOut: day(23), adults: 2, childAges: [] as number[], rooms: 1 };
const q = `checkIn=${stay.checkIn}&checkOut=${stay.checkOut}&adults=2`;

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status()).toBe(200);
  return res.headers()['set-auth-token'];
}

/** The traveller's step on the (sandbox) payment page. */
const press = (request: APIRequestContext, paymentId: string, outcome: string) =>
  request.post(`/pay/sandbox/${paymentId}`, { form: { outcome }, maxRedirects: 0 });

async function book(request: APIRequestContext, data: Record<string, unknown>) {
  const r = await request.post('/api/v1/hotels/bookings', { headers: { 'Idempotency-Key': key() }, data: { stay, guestName: 'Anna Weber', ...data } });
  expect(r.status(), await r.text()).toBe(201);
  return r.json();
}
const status = async (request: APIRequestContext, id: string) => (await (await request.get(`/api/v1/hotels/bookings/${id}`)).json()).booking;

test('prices are public and match the hotel page', async ({ request }) => {
  const r = await request.get(`/api/v1/hotels?area=old-city&${q}`);
  expect(r.status()).toBe(200);
  const { hotels } = await r.json();
  const lantern = hotels.find((h: { id: string }) => h.id === 'lantern');
  expect(lantern.from).toMatchObject({ perNight: 145, total: 435, room: 'double', rate: 'low' });
  expect(lantern.confirmation).toBe('within_30_minutes');
  // the page's plain-text twin shows the same "from" price for every hotel
  const md = await (await request.get('/baku/hotels.md')).text();
  const all = (await (await request.get(`/api/v1/hotels?${q}`)).json()).hotels;
  expect(all).toHaveLength(13);
  for (const h of all) expect(md).toMatch(new RegExp(`\\| ${h.name} \\|[^\\n]*\\| ${h.from.perNight} AZN \\|`));

  const one = await (await request.get(`/api/v1/hotels/lantern?${q}`)).json();
  const double = one.rooms.find((x: { id: string }) => x.id === 'double');
  expect(double.rates.map((x: { perNight: number }) => x.perNight)).toEqual([145, 165]);
  expect(double.rates[1]).toMatchObject({ rate: 'flex', breakfast: true, payAtHotel: true, freeCancellationUntil: day(18) });
  expect((await request.get(`/api/v1/hotels/nowhere?${q}`)).status()).toBe(404);
  expect((await request.get(`/api/v1/hotels?checkIn=${day(5)}&checkOut=${day(4)}`)).status()).toBe(422);
});

test('book at the shown price, pay at the hotel, a hotel that says no, cancel', async ({ request }) => {
  expect((await request.post('/api/v1/hotels/bookings', { data: {} })).status()).toBe(401);
  await signIn(request, 'hotel-guest@example.com');

  // confirmed at once: paid online
  const a = await book(request, { hotelId: 'harbour', room: 'double', rate: 'low', expectedTotal: 480 });
  expect(a.payment).toMatchObject({ kind: 'charge', amount: 480 });
  expect(a.continueUrl).toContain(`/pay/sandbox/${a.payment.id}`);
  expect((await press(request, a.payment.id, 'failed')).status()).toBe(303);
  expect((await status(request, a.booking.id)).status).toBe('awaiting_payment');

  // a second try is a new booking; the first one runs out by itself
  const a2 = await book(request, { hotelId: 'harbour', room: 'double', rate: 'low' });
  await press(request, a2.payment.id, 'succeeded');
  expect(await status(request, a2.booking.id)).toMatchObject({ status: 'confirmed', total: 480, payAtHotel: false });

  // the rules hold: pay at the hotel only with free cancellation; a changed price books nothing
  const noDesk = await request.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': key() },
    data: { stay, guestName: 'Anna Weber', hotelId: 'lantern', room: 'double', rate: 'low', payAtHotel: true },
  });
  expect((await noDesk.json()).error.code).toBe('pay_at_hotel_not_offered');
  const moved = await request.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': key() },
    data: { stay, guestName: 'Anna Weber', hotelId: 'lantern', room: 'double', rate: 'flex', expectedTotal: 400 },
  });
  expect(moved.status()).toBe(409);
  expect((await moved.json()).error.code).toBe('price_changed');

  // pay at the hotel, with a hotel that answers within 30 minutes: the card is only checked
  const b = await book(request, { hotelId: 'lantern', room: 'double', rate: 'flex', payAtHotel: true });
  expect(b.payment).toMatchObject({ kind: 'card_check', amount: 0 });
  expect(b.booking).toMatchObject({ toPayAtHotel: 495, freeCancellationUntil: day(18) });
  await press(request, b.payment.id, 'succeeded');
  expect((await status(request, b.booking.id)).status).toBe('waiting_hotel');
  await press(request, b.payment.id, 'hotel_no');
  const declined = await (await request.get(`/api/v1/hotels/bookings/${b.booking.id}`)).json();
  expect(declined.booking.status).toBe('declined');
  expect(declined.alternatives.length).toBeGreaterThan(0);
  expect(declined.alternatives.every((h: { stars: number; confirmation: string }) => h.stars >= 4 && h.confirmation === 'at_once')).toBe(true);

  // paid online with a 30-minute hotel: held, then taken when the hotel says yes
  const c = await book(request, { hotelId: 'lantern', room: 'double', rate: 'flex' });
  expect(c.payment.kind).toBe('hold');
  await press(request, c.payment.id, 'succeeded');
  await press(request, c.payment.id, 'hotel_yes');
  expect((await status(request, c.booking.id)).status).toBe('confirmed');

  // cancelled before the free day: all money back
  const cancel = await request.post(`/api/v1/hotels/bookings/${c.booking.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(await cancel.json()).toMatchObject({ booking: { status: 'cancelled' }, refund: 495, chargedAtHotelCard: 0 });

  const list = (await (await request.get('/api/v1/hotels/bookings')).json()).bookings;
  expect(list.length).toBe(4);
});

test('ask for a better price, book it, and another customer sees none of it', async ({ request, playwright, baseURL }) => {
  await signIn(request, 'hotel-asker@example.com');
  const ask = await request.post('/api/v1/hotels/price-requests', { headers: { 'Idempotency-Key': key() }, data: { stay, area: 'old-city' } });
  expect(ask.status(), await ask.text()).toBe(201);
  const { id } = await ask.json();

  let answer: { id: string; total: number; was: number; status: string } | undefined;
  await expect
    .poll(
      async () => {
        const r = await (await request.get(`/api/v1/hotels/price-requests/${id}`)).json();
        answer = r.answers.find((x: { hotel: { id: string } }) => x.hotel.id === 'lantern');
        return answer?.status;
      },
      { timeout: 15_000 },
    )
    .toBe('open');
  expect(answer!.was).toBe(435);
  expect(answer!.total).toBe(Math.round(435 * 0.93));

  // the lower price is only for the guests it was asked for
  for (const other of [{ adults: 1 }, { rooms: 2 }, { adults: 1, childAges: [5] }]) {
    const wrong = await request.post('/api/v1/hotels/bookings', {
      headers: { 'Idempotency-Key': key() },
      data: { stay: { ...stay, ...other }, guestName: 'Anna Weber', hotelId: 'lantern', room: 'double', rate: 'low', priceOfferId: answer!.id },
    });
    expect((await wrong.json()).error.code, JSON.stringify(other)).toBe('offer_does_not_match');
  }

  // a lower price is always confirmed at once
  const b = await book(request, { hotelId: 'lantern', room: 'double', rate: 'low', priceOfferId: answer!.id, expectedTotal: answer!.total });
  expect(b.payment).toMatchObject({ kind: 'charge', amount: answer!.total });
  await press(request, b.payment.id, 'succeeded');
  expect(await status(request, b.booking.id)).toMatchObject({ status: 'confirmed', rate: 'offer' });
  const again = await request.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': key() },
    data: { stay, guestName: 'Anna Weber', hotelId: 'lantern', room: 'double', rate: 'low', priceOfferId: answer!.id },
  });
  expect((await again.json()).error.code).toBe('offer_taken');

  // another customer, as an agent with a bearer token
  const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.21' } });
  const token = await signIn(other, 'someone-else@example.com');
  const them = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Authorization: `Bearer ${token}`, 'x-forwarded-for': '198.51.100.21' } });
  expect((await them.get(`/api/v1/hotels/bookings/${b.booking.id}`)).status()).toBe(404);
  expect((await them.post(`/api/v1/hotels/bookings/${b.booking.id}/cancel`, { headers: { 'Idempotency-Key': key() } })).status()).toBe(404);
  expect((await them.get(`/api/v1/hotels/price-requests/${id}`)).status()).toBe(404);
  expect((await (await them.get('/api/v1/hotels/bookings')).json()).bookings).toEqual([]);
  const steal = await them.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': key() },
    data: { stay, guestName: 'X Y', hotelId: 'lantern', room: 'double', rate: 'low', priceOfferId: answer!.id },
  });
  expect(steal.status()).toBe(404);
  expect((await them.get(`/pay/sandbox/${b.payment.id}`)).status()).toBe(404);
  await other.dispose();
  await them.dispose();
});

test('a request with wishes goes only to hotels that meet them, each with its cheapest fitting room', async ({ playwright, baseURL }) => {
  // its own address: sign-in tries are limited per address, and this file already signs in often
  const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.27' } });
  await signIn(request, 'hotel-wisher@example.com');
  const wants = { stars: [4, 5], minRoomM2: 30, beds: 'big', breakfast: true };
  const ask = await request.post('/api/v1/hotels/price-requests', { headers: { 'Idempotency-Key': key() }, data: { stay, wants } });
  expect(ask.status(), await ask.text()).toBe(201);
  const r = await ask.json();
  expect(r.wants).toEqual({ stars: [4, 5], minRoomM2: 30, beds: 'big', breakfast: true });
  expect(r.wishes).toEqual(['4 stars or more', 'Room 30 m² or more', 'One large bed', 'Breakfast included']);
  // 4 stars: only the family room is 30 m² or more, and breakfast comes with the flexible price;
  // 5 stars: the deluxe double is 30 m², and breakfast is in both prices, so the cheaper one.
  const hotels = await (await request.get(`/api/v1/hotels?${q}`)).json();
  const starsOf = new Map<string, number>(hotels.hotels.map((h: { id: string; stars: number }) => [h.id, h.stars]));
  const expected = [...starsOf].filter(([, s]) => s >= 4).map(([id]) => id).sort();
  expect(r.answers.map((a: { hotel: { id: string } }) => a.hotel.id).sort()).toEqual(expected);
  for (const a of r.answers as { hotel: { id: string }; room: string; rate: string }[]) {
    if (starsOf.get(a.hotel.id) === 4) expect(a).toMatchObject({ room: 'family', rate: 'flex' });
    else expect(a).toMatchObject({ room: 'double', rate: 'low' });
  }

  // wishes no hotel can meet: nothing is sent
  const none = await request.post('/api/v1/hotels/price-requests', { headers: { 'Idempotency-Key': key() }, data: { stay, wants: { minRoomM2: 60 } } });
  expect(none.status()).toBe(422);
  expect((await none.json()).error.code).toBe('no_hotels');
  // an unknown wish is refused, not ignored
  const odd = await request.post('/api/v1/hotels/price-requests', { headers: { 'Idempotency-Key': key() }, data: { stay, wants: { jacuzzi: true } } });
  expect(odd.status()).toBe(422);
  await request.dispose();
});

test('a guest books without an email code, then signs in and the booking joins the account', async ({ playwright, baseURL }) => {
  // a browser sends its Origin; with a session cookie, sign-in checks it
  const guest = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.22', origin: baseURL! } });
  expect((await guest.post('/api/auth/sign-in/anonymous')).status()).toBe(200);
  const g = await book(guest, { hotelId: 'fountain', room: 'double', rate: 'low', guestEmail: 'late-signer@example.com' });
  await press(guest, g.payment.id, 'succeeded');
  expect((await status(guest, g.booking.id)).status).toBe('confirmed');

  await signIn(guest, 'late-signer@example.com');
  const mine = (await (await guest.get('/api/v1/hotels/bookings')).json()).bookings;
  expect(mine.map((b: { id: string }) => b.id)).toContain(g.booking.id);
  await guest.dispose();
});

test('a booking cancelled before the money comes stays cancelled, and that money goes back', async ({ request }) => {
  await signIn(request, 'hotel-late@example.com');
  const a = await book(request, { hotelId: 'harbour', room: 'double', rate: 'low', expectedTotal: 480 });
  expect((await request.post(`/api/v1/hotels/bookings/${a.booking.id}/cancel`, { headers: { 'Idempotency-Key': key() } })).status()).toBe(200);
  await press(request, a.payment.id, 'succeeded');
  expect((await status(request, a.booking.id)).status).toBe('cancelled');
  expect(await (await request.get(`/pay/sandbox/${a.payment.id}`)).text()).toContain('The money went back to your card');
});
