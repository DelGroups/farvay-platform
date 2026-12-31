import { expect, test, type APIRequestContext } from '@playwright/test';

// A hotel answers in its own panel: says yes or no to a booking within 30 minutes, and answers "better price" questions.
// Another hotel's company, a transfer company, a traveller and a stranger are refused.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');

const key = () => `hotel-panel-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const stay = { checkIn: day(30), checkOut: day(33), adults: 2, childAges: [5], rooms: 1 };

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
}
const press = (request: APIRequestContext, paymentId: string, outcome: string) => request.post(`/pay/sandbox/${paymentId}`, { form: { outcome }, maxRedirects: 0 });

test('a hotel says yes and no to bookings and answers a better price question; others are refused', async ({ playwright, baseURL }) => {
  const ctx = (ip: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  const guest = await ctx('198.51.100.71');
  const hotel = await ctx('198.51.100.72');
  const cars = await ctx('198.51.100.73');
  const stranger = await ctx('198.51.100.74');

  await signIn(hotel, 'owner@demo-hotel.example');
  const me = await (await hotel.get('/api/v1/partner/me')).json();
  expect(me.company).toMatchObject({ service: 'hotel', listing: 'north-wind', sample: true });

  // The guest books North Wind (a hotel that answers within 30 minutes) twice, paying online: the amount is only held.
  await signIn(guest, `hotel-guest-${Date.now()}@example.com`);
  const book = async () => {
    const r = await guest.post('/api/v1/hotels/bookings', {
      headers: { 'Idempotency-Key': key() },
      data: { stay, guestName: 'Lea Martin', guestPhone: '+994501112233', hotelId: 'north-wind', room: 'triple', rate: 'flex' },
    });
    expect(r.status(), await r.text()).toBe(201);
    const b = await r.json();
    expect(b.payment.kind).toBe('hold');
    await press(guest, b.payment.id, 'succeeded');
    // North Wind's company has joined, so the traveller's test payment page cannot answer for the hotel.
    expect(await (await guest.get(`/pay/sandbox/${b.payment.id}`)).text()).toContain('The hotel answers in its own panel');
    await press(guest, b.payment.id, 'hotel_yes');
    expect((await (await guest.get(`/api/v1/hotels/bookings/${b.booking.id}`)).json()).booking.status).toBe('waiting_hotel');
    return b.booking.id as string;
  };
  const yes = await book();
  const no = await book();

  // The hotel sees both, waiting, with the guest's name for check-in and never the phone or email.
  const list = (await (await hotel.get('/api/v1/partner/hotel/bookings')).json()).bookings;
  const mine = list.filter((b: { id: string }) => b.id === yes || b.id === no);
  expect(mine).toHaveLength(2);
  expect(mine[0]).toMatchObject({ status: 'waiting_hotel', guestName: 'Lea', nights: 3, adults: 2, children: 1, room: { name: 'Family room' } });
  expect(mine[0].answerBy).toBeTruthy();
  expect(JSON.stringify(list)).not.toContain('+99450');

  // Others are refused: a stranger, a transfer company, and the guest.
  await signIn(stranger, `stranger-hotel-${Date.now()}@example.com`);
  for (const c of [stranger, guest]) {
    expect((await c.get('/api/v1/partner/hotel/bookings')).status()).toBe(403);
    expect((await c.post(`/api/v1/partner/hotel/bookings/${yes}/answer`, { headers: { 'Idempotency-Key': key() }, data: { answer: 'no' } })).status()).toBe(403);
  }
  await signIn(cars, 'owner@demo-partner.example');
  const notHotel = await cars.get('/api/v1/partner/hotel/bookings');
  expect(notHotel.status()).toBe(403);
  expect((await notHotel.json()).error.code).toBe('not_a_hotel');
  expect((await cars.post(`/api/v1/partner/hotel/bookings/${yes}/answer`, { headers: { 'Idempotency-Key': key() }, data: { answer: 'yes' } })).status()).toBe(403);
  expect((await cars.get('/api/v1/partner/hotel/price-questions')).status()).toBe(403);

  // Yes takes the held amount; no lets it go. A second answer is refused.
  const a = await hotel.post(`/api/v1/partner/hotel/bookings/${yes}/answer`, { headers: { 'Idempotency-Key': key() }, data: { answer: 'yes' } });
  expect(a.status(), await a.text()).toBe(200);
  expect((await a.json()).booking.status).toBe('confirmed');
  const n = await hotel.post(`/api/v1/partner/hotel/bookings/${no}/answer`, { headers: { 'Idempotency-Key': key() }, data: { answer: 'no' } });
  expect((await n.json()).booking.status).toBe('declined');
  expect((await hotel.post(`/api/v1/partner/hotel/bookings/${yes}/answer`, { headers: { 'Idempotency-Key': key() }, data: { answer: 'no' } })).status()).toBe(409);
  expect((await (await guest.get(`/api/v1/hotels/bookings/${yes}`)).json()).booking.status).toBe('confirmed');
  expect((await (await guest.get(`/api/v1/hotels/bookings/${no}`)).json()).booking.status).toBe('declined');
  const after = (await (await hotel.get('/api/v1/partner/hotel/bookings')).json()).bookings;
  expect(after.find((b: { id: string }) => b.id === yes).guestName).toBe('Lea Martin');
  expect(after.find((b: { id: string }) => b.id === no).guestName).toBe('Lea');

  // Another hotel's booking looks like no booking at all.
  const other = await guest.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': key() },
    data: { stay, guestName: 'Lea Martin', hotelId: 'lantern', room: 'family', rate: 'flex' },
  });
  const ob = await other.json();
  await press(guest, ob.payment.id, 'succeeded');
  expect((await hotel.post(`/api/v1/partner/hotel/bookings/${ob.booking.id}/answer`, { headers: { 'Idempotency-Key': key() }, data: { answer: 'yes' } })).status()).toBe(404);

  // "Ask for a better price" at North Wind: the hotel answers itself, no sample answer stands in for it.
  const ask = await guest.post('/api/v1/hotels/price-requests', { headers: { 'Idempotency-Key': key() }, data: { stay, hotelIds: ['north-wind', 'lantern'] } });
  expect(ask.status(), await ask.text()).toBe(201);
  const reqId = (await ask.json()).id;
  const qs = (await (await hotel.get('/api/v1/partner/hotel/price-questions')).json()).questions;
  expect(qs.length).toBeGreaterThan(0);
  const qn = qs[qs.length - 1];
  expect(qn).toMatchObject({ nights: 3, adults: 2, children: 1 });
  expect(JSON.stringify(qs)).not.toContain('@example.com');
  const was = qn.shown;
  const tooHigh = await hotel.post(`/api/v1/partner/hotel/price-questions/${qn.id}`, { headers: { 'Idempotency-Key': key() }, data: { total: was } });
  expect(tooHigh.status()).toBe(422);
  expect((await cars.post(`/api/v1/partner/hotel/price-questions/${qn.id}`, { headers: { 'Idempotency-Key': key() }, data: { total: was - 20 } })).status()).toBe(403);
  const ok = await hotel.post(`/api/v1/partner/hotel/price-questions/${qn.id}`, { headers: { 'Idempotency-Key': key() }, data: { total: was - 20 } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect((await hotel.post(`/api/v1/partner/hotel/price-questions/${qn.id}`, { headers: { 'Idempotency-Key': key() }, data: { total: null } })).status()).toBe(409);

  // The traveller sees the hotel's lower price at once and can book it.
  const r = await (await guest.get(`/api/v1/hotels/price-requests/${reqId}`)).json();
  const nw = r.answers.find((x: { hotel: { id: string } }) => x.hotel.id === 'north-wind');
  expect(nw).toMatchObject({ status: 'open', total: was - 20, was });
  for (const c of [guest, hotel, cars, stranger]) await c.dispose();
});
