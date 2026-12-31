import { expect, test, type APIRequestContext } from '@playwright/test';
import { closedReason, placeById, sampleSeats } from '@/lib/tickets';

// A ticket seller sees who comes at each time and checks codes at the door: a good ticket for today once, never twice.
// A stranger, a traveller, a hotel and a transfer company are refused; another place's code is not known.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');

const key = () => `tickets-panel-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
}
const press = (request: APIRequestContext, paymentId: string, outcome: string) => request.post(`/pay/sandbox/${paymentId}`, { form: { outcome }, maxRedirects: 0 });

test('a ticket seller sees its departures and checks codes at the door; others are refused', async ({ playwright, baseURL }) => {
  const ctx = (ip: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  const guest = await ctx('198.51.100.91');
  const seller = await ctx('198.51.100.92');
  const hotel = await ctx('198.51.100.93');
  const stranger = await ctx('198.51.100.94');

  await signIn(guest, `ticket-guest-${Date.now()}@example.com`);
  const buy = async (items: Record<string, unknown>[]) => {
    const r = await guest.post('/api/v1/tickets/orders', {
      headers: { 'Idempotency-Key': key() },
      data: { name: 'Omar Haddad', email: 'omar@example.com', phone: '+994 50 111 22 33', items },
    });
    expect(r.status(), await r.text()).toBe(201);
    const a = await r.json();
    await press(guest, a.payment.id, 'succeeded');
    return (await (await guest.get(`/api/v1/tickets/orders/${a.order.id}`)).json()).order;
  };

  // Tomorrow's cruise and a Maiden Tower ticket (another seller's place).
  const boat = placeById('bay-cruise')!;
  const slot = boat.slots!.find((t) => sampleSeats(day(1), t) >= 3)!;
  const later = await buy([{ place: 'bay-cruise', day: day(1), slot, quantities: { adult: 2, child: 1 } }]);
  const tower = await buy([{ place: 'maiden-tower', day: day(3), quantities: { adult: 1 } }]);

  await signIn(seller, 'owner@demo-tickets.example');
  const me = await (await seller.get('/api/v1/partner/me')).json();
  expect(me.company).toMatchObject({ service: 'ticket', listing: 'bay-cruise', sample: true });
  const dep = await (await seller.get('/api/v1/partner/tickets/departures')).json();
  expect(dep.place.id).toBe('bay-cruise');
  expect(dep.departures).toHaveLength(30); // ten days, three times
  const row = dep.departures.find((d: { day: string; time: string }) => d.day === day(1) && d.time === slot);
  expect(row).toMatchObject({ people: 3, orders: 1, checkedIn: 0, total: 62, seats: sampleSeats(day(1), slot), seatsLeft: sampleSeats(day(1), slot) - 3 });
  expect(JSON.stringify(dep)).not.toMatch(/omar@|\+994|Haddad/);

  // Tomorrow's ticket is not for today; another place's code is not known; nothing is let in by them.
  const tomorrow = await (await seller.post('/api/v1/partner/tickets/check', { headers: { 'Idempotency-Key': key() }, data: { code: later.tickets[0].code } })).json();
  expect(tomorrow).toMatchObject({ result: 'other_day', day: day(1), time: slot, firstName: 'Omar', people: 3 });
  const notOurs = await (await seller.post('/api/v1/partner/tickets/check', { headers: { 'Idempotency-Key': key() }, data: { code: tower.tickets[0].code } })).json();
  expect(notOurs).toEqual({ result: 'unknown' });

  // Today's cruise, if one can still be booked at this hour: let in once, then "used before".
  const today = boat.slots!.find((t) => closedReason(boat, day(0), t, new Date()) === null && sampleSeats(day(0), t) >= 2);
  if (today) {
    const now = await buy([{ place: 'bay-cruise', day: day(0), slot: today, quantities: { adult: 2 } }]);
    const code = now.tickets[0].code as string;
    const ok = await (await seller.post('/api/v1/partner/tickets/check', { headers: { 'Idempotency-Key': key() }, data: { code: code.toLowerCase() } })).json();
    expect(ok).toMatchObject({ result: 'ok', firstName: 'Omar', people: 2, tickets: [{ type: 'Adult', count: 2 }] });
    const again = await (await seller.post('/api/v1/partner/tickets/check', { headers: { 'Idempotency-Key': key() }, data: { code } })).json();
    expect(again.result).toBe('used');
    const after = (await (await seller.get('/api/v1/partner/tickets/departures')).json()).departures.find((d: { day: string; time: string }) => d.day === day(0) && d.time === today);
    expect(after.checkedIn).toBe(2);
    // A ticket used at the door cannot be cancelled.
    const cancel = await guest.post(`/api/v1/tickets/orders/${now.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
    expect(cancel.status()).toBe(409);
    expect((await cancel.json()).error.code).toBe('ticket_used');
  } else test.info().annotations.push({ type: 'note', description: 'No cruise left to book today: the door check of a good ticket was not run.' });

  // Others are refused.
  await signIn(stranger, `stranger-tickets-${Date.now()}@example.com`);
  await signIn(hotel, 'owner@demo-hotel.example');
  for (const c of [stranger, guest, hotel]) {
    expect((await c.get('/api/v1/partner/tickets/departures')).status()).toBe(403);
    expect((await c.post('/api/v1/partner/tickets/check', { headers: { 'Idempotency-Key': key() }, data: { code: later.tickets[0].code } })).status()).toBe(403);
  }
  const why = await hotel.get('/api/v1/partner/tickets/departures');
  expect((await why.json()).error.code).toBe('not_a_ticket_seller');
  expect((await seller.get('/api/v1/partner/hotel/bookings')).status()).toBe(403);
  for (const c of [guest, seller, hotel, stranger]) await c.dispose();
});
