import { expect, test, type APIRequestContext } from '@playwright/test';
import { sellerById } from '@/server/tickets/sellers';
import { cancelRule, closedReason, COMBOS, comboCancelUntil, freeCancelUntil, placeById, PLACES, sampleSeats } from '@/lib/tickets';

// An AI agent books fixed-price tickets through the public API only (ADR 0011),
// and another customer cannot see, pay or cancel them.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.40' } });

const key = () => `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const who = { name: 'Anna Weber', email: 'anna@example.com', phone: '+49 151 2345678' };

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  expect((await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
}
const press = (request: APIRequestContext, paymentId: string, outcome: string) =>
  request.post(`/pay/sandbox/${paymentId}`, { form: { outcome }, maxRedirects: 0 });
const order = (request: APIRequestContext, data: Record<string, unknown>) =>
  request.post('/api/v1/tickets/orders', { headers: { 'Idempotency-Key': key() }, data: { ...who, ...data } });

test('places, hours and prices are public', async ({ request }) => {
  const all = await (await request.get('/api/v1/tickets')).json();
  expect(all.places).toHaveLength(8);
  const tower = all.places.find((p: { id: string }) => p.id === 'maiden-tower');
  expect(tower.types.map((t: { price: number }) => t.price)).toEqual([19, 9, 0]);
  const fire = all.places.find((p: { id: string }) => p.id === 'ateshgah');
  expect(fire.combos.map((c: { id: string; price: number }) => [c.id, c.price])).toEqual([
    ['two', 25],
    ['three', 35],
  ]);

  const boat = await (await request.get(`/api/v1/tickets/bay-cruise?day=${day(30)}`)).json();
  expect(boat.slots.map((s: { time: string }) => s.time)).toEqual(['16:30', '18:00', '19:30']);
  expect(boat.slots[0].seatsLeft).toBe(sampleSeats(day(30), '16:30'));
  expect(boat.freeCancelUntil).toBe(day(29));
  expect(boat.place.cancelRule).toBe('Free to cancel until the end of the day before the visit.');
  // each place says who sells it (ADR 0034): the boat is our partner's, the sights come from the city seller (a stand-in)
  expect(boat.place.seller.id).toBe('own');
  expect(tower.seller).toMatchObject({ id: 'city-seller', name: 'City ticket seller (sample)' });
  expect((await request.get('/api/v1/tickets/nowhere')).status()).toBe(404);
  expect((await request.get('/api/v1/tickets/maiden-tower?day=soon')).status()).toBe(422);
});

test('book at the shown price, pay, get door codes; another customer sees none of it', async ({ request, playwright, baseURL }) => {
  expect((await request.post('/api/v1/tickets/orders', { data: {} })).status()).toBe(401);
  await signIn(request, 'ticket-buyer@example.com');

  // the price the person saw must still be the price
  const changed = await order(request, { items: [{ place: 'maiden-tower', day: day(10), quantities: { adult: 2 } }], expectedTotal: 30 });
  expect(changed.status()).toBe(409);
  expect((await changed.json()).error.code).toBe('price_changed');
  // a small child comes with someone who pays; the boat needs a phone; unknown types are refused
  const baby = await order(request, { items: [{ place: 'maiden-tower', day: day(10), quantities: { baby: 1 } }] });
  expect((await baby.json()).error.code).toBe('needs_paying_ticket');
  const noPhone = await order(request, { phone: undefined, items: [{ place: 'bay-cruise', day: day(10), slot: '19:30', quantities: { adult: 1 } }] });
  expect((await noPhone.json()).error.code).toBe('phone_needed');
  const odd = await order(request, { items: [{ place: 'maiden-tower', day: day(10), quantities: { senior: 1 } }] });
  expect((await odd.json()).error.code).toBe('unknown_ticket_type');
  const past = await order(request, { items: [{ place: 'maiden-tower', day: day(-1), quantities: { adult: 1 } }] });
  expect((await past.json()).error.code).toBe('not_bookable');

  // Maiden Tower 2 adults + 1 child + 1 small child, and the fire combo for 2 adults
  const r = await order(request, {
    items: [
      { place: 'maiden-tower', day: day(10), quantities: { adult: 2, child: 1, baby: 1 } },
      { place: 'ateshgah', combo: 'two', day: day(11), quantities: { adult: 2 } },
    ],
    expectedTotal: 97,
  });
  expect(r.status(), await r.text()).toBe(201);
  const a = await r.json();
  expect(a.order).toMatchObject({ status: 'awaiting_payment', total: 97, currency: 'AZN' });
  expect(a.order.tickets[1].places).toEqual(['ateshgah', 'yanardag']);
  expect(a.order.tickets[0].code).toBeNull();
  expect(a.continueUrl).toContain(`/pay/sandbox/${a.payment.id}`);

  // a stranger cannot see, pay or cancel it
  const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.41' } });
  await signIn(other, 'ticket-stranger@example.com');
  expect((await other.get(`/api/v1/tickets/orders/${a.order.id}`)).status()).toBe(404);
  expect((await other.post(`/api/v1/tickets/orders/${a.order.id}/cancel`, { headers: { 'Idempotency-Key': key() } })).status()).toBe(404);
  expect((await other.get(`/pay/sandbox/${a.payment.id}`)).status()).toBe(404);
  expect((await press(other, a.payment.id, 'succeeded')).status()).toBe(404);
  expect((await (await other.get('/api/v1/tickets/orders')).json()).orders).toHaveLength(0);
  await other.dispose();

  await press(request, a.payment.id, 'succeeded');
  const paid = (await (await request.get(`/api/v1/tickets/orders/${a.order.id}`)).json()).order;
  expect(paid.status).toBe('paid');
  for (const t of paid.tickets) expect(t.code).toMatch(/^[A-Z0-9]{4,}$/);
  expect(paid.tickets.map((t: { seller: { id: string } }) => t.seller.id)).toEqual(['city-seller', 'city-seller']);
  expect(paid.tickets[0].seller.entry).toContain('not valid at the gate');
  expect((await (await request.get('/api/v1/tickets/orders')).json()).orders.map((o: { id: string }) => o.id)).toContain(a.order.id);

  // free until the end of the day before: all the money back
  const c = await request.post(`/api/v1/tickets/orders/${a.order.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(c.status()).toBe(200);
  expect(await c.json()).toMatchObject({ refund: 97, order: { status: 'cancelled' } });
  const trips = await (await request.get('/api/v1/me/trips')).json();
  expect(trips.cancelled).toContainEqual(expect.objectContaining({ id: a.order.id, kind: 'ticket', title: 'Maiden Tower and 1 more', total: 97 }));

  // cancelled before paying: a payment that arrives after it changes nothing
  const late = await (await order(request, { items: [{ place: 'maiden-tower', day: day(13), quantities: { adult: 1 } }] })).json();
  expect((await request.post(`/api/v1/tickets/orders/${late.order.id}/cancel`, { headers: { 'Idempotency-Key': key() } })).status()).toBe(200);
  await press(request, late.payment.id, 'succeeded');
  expect((await (await request.get(`/api/v1/tickets/orders/${late.order.id}`)).json()).order).toMatchObject({ status: 'cancelled', tickets: [{ code: null }] });
  expect(await (await request.get(`/pay/sandbox/${late.payment.id}`)).text()).toContain('Paid back'); // the money that came anyway goes back

  // a failed payment (on a place open every day: the museum is closed on Mondays, so a fixed day broke on some dates)
  const f = await (await order(request, { items: [{ place: 'maiden-tower', day: day(12), quantities: { adult: 1 } }] })).json();
  await press(request, f.payment.id, 'failed');
  expect((await (await request.get(`/api/v1/tickets/orders/${f.order.id}`)).json()).order).toMatchObject({ status: 'awaiting_payment', tickets: [{ code: null }] });
});

test('the boat cannot sell more seats than it has, and a ticket for today stays', async ({ request }) => {
  await signIn(request, 'ticket-boat@example.com');
  // a day whose 19:30 boat has room
  let d = 20;
  while (sampleSeats(day(d), '19:30') < 8) d++;
  const seats = sampleSeats(day(d), '19:30');
  const boat = (n: number) => order(request, { items: [{ place: 'bay-cruise', day: day(d), slot: '19:30', quantities: { adult: Math.min(n, 30), child: Math.max(0, n - 30) } }] });
  const first = await boat(seats - 2);
  expect(first.status(), await first.text()).toBe(201);
  expect((await first.json()).order.tickets[0].seller.id).toBe('own'); // our partner's boat: our seat count and door code
  const left = (await (await request.get(`/api/v1/tickets/bay-cruise?day=${day(d)}`)).json()).slots[2].seatsLeft;
  expect(left).toBe(2);
  const tooMany = await boat(3);
  expect(tooMany.status()).toBe(409);
  expect(await tooMany.json()).toMatchObject({ error: { code: 'not_enough_seats' } });
  expect((await boat(2)).status()).toBe(201);
  expect((await (await request.get(`/api/v1/tickets/bay-cruise?day=${day(d)}`)).json()).slots[2]).toMatchObject({ seatsLeft: 0, bookable: false });

  // a paid ticket for today cannot be cancelled (only when a place is still open today)
  const tower = placeById('maiden-tower')!;
  test.skip(closedReason(tower, day(0), undefined) !== null, 'Maiden Tower closes within the hour now');
  const t = await (await order(request, { items: [{ place: 'maiden-tower', day: day(0), quantities: { adult: 1 } }] })).json();
  expect(t.order.tickets[0].freeCancelUntil).toBeNull();
  await press(request, t.payment.id, 'succeeded');
  const no = await request.post(`/api/v1/tickets/orders/${t.order.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(no.status()).toBe(409);
  expect((await no.json()).error.code).toBe('too_late_to_cancel');
});

// Each ticket follows its own seller's cancellation rule (Del, 2026-12-29); the last free day is fixed when it is bought.
test('every ticket keeps its own cancellation rule', () => {
  const base = PLACES[0]!;
  const now = new Date('2027-03-10T08:00:00Z'); // Baku: 10 March, noon
  expect(freeCancelUntil({ ...base, cancel: { freeDaysBefore: 1 } }, '2027-03-12', now)).toBe('2027-03-11');
  expect(freeCancelUntil({ ...base, cancel: { freeDaysBefore: 3 } }, '2027-03-12', now)).toBeNull();
  expect(freeCancelUntil({ ...base, cancel: { freeDaysBefore: 3 } }, '2027-03-20', now)).toBe('2027-03-17');
  expect(freeCancelUntil({ ...base, cancel: { freeDaysBefore: 0 } }, '2027-03-10', now)).toBe('2027-03-10');
  expect(freeCancelUntil({ ...base, cancel: null }, '2027-03-20', now)).toBeNull();
  expect(cancelRule({ ...base, cancel: null })).toBe('This ticket cannot be cancelled for free.');
  expect(cancelRule({ ...base, cancel: { freeDaysBefore: 3 } })).toBe('Free to cancel until the end of 3 days before the visit.');
  expect(PLACES.every((p) => p.cancel !== undefined)).toBe(true);
  // A combo takes the strictest rule of its places (all samples: the day before).
  const combo = COMBOS[0]!;
  expect(comboCancelUntil(combo, '2027-03-20', now)).toBe('2027-03-19');
});

test('every catalogue ticket comes from a known seller; an unknown seller is an error', () => {
  for (const p of PLACES) expect(sellerById(p.seller).id).toBe(p.seller);
  expect(() => sellerById('nobody')).toThrow(/Unknown ticket seller/);
});
