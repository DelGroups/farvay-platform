import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { EVENTS, hallSeats, sessionsOf, zoneSampleLeft } from '@/lib/events';
import { getDb } from '@/server/db';
import { ticketPayment, user } from '@/server/db/schema';
import { createEventOrder } from '@/server/event-tickets/service';
import { settleTicketPayment } from '@/server/tickets/service';

// An AI agent books event tickets (concerts, theatre, children's shows) through the public API only (ADR 0036):
// seats on a plan, kept for 10 minutes, one ticket per seat, each event's own cancellation rule;
// another customer cannot take the same seat or see the order.
// The programme is the approved design's sample; its dates are days from today in Baku (see ADR 0036).
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.18.9.1' } });

/** The date n days from today in Baku. Leyli and Majnun's second date is 15 days ahead, at 19:00. */
const ahead = (n: number) => new Date(Date.parse(new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10)) + n * 86_400_000).toISOString().slice(0, 10);
const LEYLI_2 = ahead(15);

const key = () => `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const who = { name: 'Anna Weber', email: 'anna@example.com' };

async function signIn(request: APIRequestContext, email: string) {
  expect(
    (
      await request.post('/api/auth/email-otp/send-verification-otp', {
        data: { email, type: 'sign-in' },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.post('/api/auth/sign-in/email-otp', {
        data: { email, otp: '123456' },
      })
    ).status(),
  ).toBe(200);
}
const press = (request: APIRequestContext, paymentId: string, outcome: string) =>
  request.post(`/pay/sandbox/${paymentId}`, {
    form: { outcome },
    maxRedirects: 0,
  });
const keepSeats = (request: APIRequestContext, data: Record<string, unknown>) =>
  request.post('/api/v1/events/orders', {
    headers: { 'Idempotency-Key': key() },
    data,
  });
type SeatRow = {
  id: string;
  free: boolean;
  price: number;
  band: string;
  label: string;
};

test('the server sees the same sample seats as the approved page', () => {
  // The page works out the "already sold" sample seats in the browser; the server must agree seat by seat.
  const dir = path.join(process.cwd(), 'public', 'assets', 'events');
  const ctx: Record<string, unknown> = { module: { exports: {} }, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'data.js'), 'utf8') + ';this.EV_DATA=EV_DATA', ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'events.js'), 'utf8') + ';this.seats=seats;this.zoneLeft=zoneLeft', ctx);
  const pageSeats = ctx.seats as (e: unknown, si: number) => { id: string; free: boolean; price: number }[];
  const pageZone = ctx.zoneLeft as (e: unknown, si: number, z: unknown) => number;
  const pageEvents = (ctx.EV_DATA as { EVENTS: { id: string }[] }).EVENTS;
  for (const e of EVENTS)
    e.ses.forEach((_, si) => {
      const pe = pageEvents.find((x) => x.id === e.id)!;
      if (e.hall) expect(hallSeats(e, si).map((s) => [s.id, !s.sampleTaken, s.price])).toEqual(pageSeats(pe, si).map((s) => [s.id, s.free, s.price]));
      else for (const z of e.zones!) expect(zoneSampleLeft(e, si, z)).toBe(pageZone(pe, si, z));
    });
});

test('events are public: dates, prices, seats and the cancellation rule', async ({ request }) => {
  const all = await (await request.get('/api/v1/events')).json();
  expect(all.events).toHaveLength(8);
  const leyli = all.events.find((e: { id: string }) => e.id === 'leyli-and-majnun');
  expect(leyli).toMatchObject({
    seating: 'numbered',
    currency: 'AZN',
    maxTickets: 6,
    seller: { id: 'city-seller' },
  });
  expect(leyli.sessions[1]).toMatchObject({
    n: 2,
    day: LEYLI_2,
    time: '19:00',
    startsAt: `${LEYLI_2}T15:00:00.000Z`,
    cancelUntil: `${ahead(13)}T15:00:00.000Z`,
  });
  const one = await (await request.get('/api/v1/events/leyli-and-majnun?session=2')).json();
  expect(one.seats.length).toBeGreaterThan(100);
  expect(one.seats[0].label).toMatch(/^Stalls, row 1, seat 1, \d+ AZN$/);
  expect(one.areas).toBeNull();
  const jazz = await (await request.get('/api/v1/events/winter-lights')).json();
  expect(jazz.seats).toBeNull();
  expect(jazz.areas.map((a: { id: string }) => a.id)).toEqual(['front', 'stand', 'seat']);
  expect((await request.get('/api/v1/events/nowhere')).status()).toBe(404);
  expect((await request.get('/api/v1/events/leyli-and-majnun?session=9')).status()).toBe(422);
  expect((await request.get('/baku/events/the-nutcracker', { maxRedirects: 0 })).headers().location).toBe('/baku/events#event-the-nutcracker');
});

test('keep seats, nobody else can take them, pay with details, cancel with the event’s own refund', async ({ request, playwright, baseURL }) => {
  expect((await request.post('/api/v1/events/orders', { data: {} })).status()).toBe(401);
  await signIn(request, 'event-buyer@example.com');
  const plan = (await (await request.get('/api/v1/events/leyli-and-majnun?session=2')).json()).seats as SeatRow[];
  const free = plan.filter((s) => s.free && s.band === 'C').slice(0, 2);
  const sum = free.reduce((a, s) => a + s.price, 0);

  // the rules: at most 6, seats not areas, no taken seat, the price the person saw
  expect(
    (
      await (
        await keepSeats(request, {
          event: 'leyli-and-majnun',
          session: 2,
          seats: plan
            .filter((s) => s.free)
            .slice(0, 7)
            .map((s) => s.id),
        })
      ).json()
    ).error.code,
  ).toBe('invalid_input');
  expect(
    (
      await (
        await keepSeats(request, {
          event: 'leyli-and-majnun',
          session: 2,
          areas: { stand: 1 },
        })
      ).json()
    ).error.code,
  ).toBe('numbered_seats');
  const sold = plan.find((s) => !s.free)!;
  expect(
    (
      await (
        await keepSeats(request, {
          event: 'leyli-and-majnun',
          session: 2,
          seats: [sold.id],
        })
      ).json()
    ).error.code,
  ).toBe('seat_taken');
  expect(
    (
      await (
        await keepSeats(request, {
          event: 'leyli-and-majnun',
          session: 2,
          seats: free.map((s) => s.id),
          expectedTotal: sum + 1,
        })
      ).json()
    ).error.code,
  ).toBe('price_changed');

  const r = await keepSeats(request, {
    event: 'leyli-and-majnun',
    session: 2,
    seats: free.map((s) => s.id),
    expectedTotal: sum,
  });
  expect(r.status(), await r.text()).toBe(201);
  const a = await r.json();
  expect(a.order).toMatchObject({
    status: 'awaiting_payment',
    total: sum,
    name: '',
    email: null,
  });
  expect(a.order.tickets.map((t: { seat: { id: string } }) => t.seat.id)).toEqual(free.map((s) => s.id));
  expect(a.order.tickets[0]).toMatchObject({
    kind: 'event',
    place: { name: 'Leyli and Majnun' },
    day: LEYLI_2,
    time: '19:00',
    refundPct: 70,
    code: null,
  });
  expect(new Date(a.order.payBy).getTime() - Date.now()).toBeLessThanOrEqual(10 * 60_000);
  expect((await (await request.get('/api/v1/events/leyli-and-majnun?session=2')).json()).seats.find((s: SeatRow) => s.id === free[0]!.id).free).toBe(false);

  // another customer: the seat is taken, and the order is not theirs
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-forwarded-for': '198.18.9.2' },
  });
  await signIn(other, 'event-stranger@example.com');
  expect(
    (
      await (
        await keepSeats(other, {
          event: 'leyli-and-majnun',
          session: 2,
          seats: [free[0]!.id],
        })
      ).json()
    ).error.code,
  ).toBe('seat_taken');
  expect((await other.get(`/api/v1/tickets/orders/${a.order.id}`)).status()).toBe(404);
  expect(
    (
      await other.post(`/api/v1/events/orders/${a.order.id}/details`, {
        data: who,
      })
    ).status(),
  ).toBe(404);
  expect((await press(other, a.payment.id, 'succeeded')).status()).toBe(404);
  await other.dispose();

  // the card page does not open before the details step
  expect((await request.get(`/pay/sandbox/${a.payment.id}`)).status()).toBe(409);
  expect((await press(request, a.payment.id, 'succeeded')).status()).toBe(409);
  expect((await (await request.get(`/api/v1/tickets/orders/${a.order.id}`)).json()).order.status).toBe('awaiting_payment');
  const again = await (
    await keepSeats(request, {
      event: 'leyli-and-majnun',
      session: 2,
      seats: free.map((s) => s.id),
    })
  ).json();
  expect(again.error.code).toBe('seat_taken'); // still kept by the first order

  // the details, then a new payment for the same order
  expect(
    (
      await request.post(`/api/v1/events/orders/${a.order.id}/details`, {
        data: who,
      })
    ).status(),
  ).toBe(200);
  const b = await (
    await keepSeats(request, {
      event: 'leyli-and-majnun',
      session: 2,
      seats: [plan.filter((s) => s.free && s.band === 'C')[2]!.id],
      ...who,
    })
  ).json();
  await press(request, b.payment.id, 'succeeded');
  const paid = (await (await request.get(`/api/v1/tickets/orders/${b.order.id}`)).json()).order;
  expect(paid.status).toBe('paid');
  expect(paid.tickets[0].code).toMatch(/^[A-Z0-9-]{4,}$/);
  const trips = await (await request.get('/api/v1/me/trips')).json();
  expect(trips.upcoming).toContainEqual(
    expect.objectContaining({
      id: b.order.id,
      kind: 'ticket',
      title: 'Leyli and Majnun',
      when: `${LEYLI_2}, 19:00, 1 ticket`,
    }),
  );

  // cancelled within the rule: 70% of the price back
  const c = await request.post(`/api/v1/tickets/orders/${b.order.id}/cancel`, {
    headers: { 'Idempotency-Key': key() },
  });
  expect(c.status()).toBe(200);
  expect((await c.json()).refund).toBe(Math.floor(paid.total * 70) / 100);
  // the unpaid first order lets its seats go when cancelled
  expect(
    (
      await request.post(`/api/v1/tickets/orders/${a.order.id}/cancel`, {
        headers: { 'Idempotency-Key': key() },
      })
    ).status(),
  ).toBe(200);
  expect((await (await request.get('/api/v1/events/leyli-and-majnun?session=2')).json()).seats.find((s: SeatRow) => s.id === free[0]!.id).free).toBe(true);
});

test('areas without numbered seats count down, and a ticket that cannot be cancelled stays', async ({ request }) => {
  await signIn(request, 'event-buyer2@example.com');
  const before = (await (await request.get('/api/v1/events/winter-lights')).json()).areas.find((a: { id: string }) => a.id === 'stand');
  expect(
    (
      await (
        await keepSeats(request, {
          event: 'winter-lights',
          session: 1,
          seats: ['S1-1'],
        })
      ).json()
    ).error.code,
  ).toBe('no_numbered_seats');
  const w = await keepSeats(request, {
    event: 'winter-lights',
    session: 1,
    areas: { stand: 2 },
    ...who,
  });
  expect(w.status(), await w.text()).toBe(201);
  expect((await w.json()).order.tickets.map((t: { seat: { label: string } }) => t.seat.label)).toEqual(['Standing', 'Standing']);
  const after = (await (await request.get('/api/v1/events/winter-lights')).json()).areas.find((a: { id: string }) => a.id === 'stand');
  expect(after.left).toBe(before.left - 2);

  // a children's show with no cancellation: paid stays paid
  const plan = (await (await request.get('/api/v1/events/peter-and-the-wolf')).json()).seats as SeatRow[];
  const p = await (
    await keepSeats(request, {
      event: 'peter-and-the-wolf',
      session: 1,
      seats: [plan.find((s) => s.free)!.id],
      ...who,
    })
  ).json();
  await press(request, p.payment.id, 'succeeded');
  const c = await request.post(`/api/v1/tickets/orders/${p.order.id}/cancel`, {
    headers: { 'Idempotency-Key': key() },
  });
  expect(c.status()).toBe(409);
  expect((await c.json()).error.code).toBe('too_late_to_cancel');
});

test('money taken before the details step goes straight back', async ({}, info) => {
  // The pay page refuses before the details; if a gateway still says "paid", nothing is kept and no ticket is made.
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const buyer = `ev-nodetails-${info.project.name}-${Date.now()}`;
  await db.insert(user).values({ id: buyer, name: buyer, email: `${buyer}@example.com`, emailVerified: true });
  const e = EVENTS.find((x) => x.id === 'leyli-and-majnun')!;
  const seat = hallSeats(e, 1).find((s) => !s.sampleTaken && s.band === 'P')!;
  const r = await createEventOrder(db, buyer, { event: e.id, session: 2, seats: [seat.id] }, 'k1', new Date('2027-01-05T10:00:00Z'));
  const p = await settleTicketPayment(db, r.payment.id, 'succeeded', new Date('2027-01-05T10:01:00Z'));
  expect(p).toMatchObject({ status: 'refunded', refundedMinor: r.payment.amountMinor });
  expect((await db.select().from(ticketPayment).where(eq(ticketPayment.id, r.payment.id)))[0]!.status).toBe('refunded');
});

test('the sample dates roll: the page and its twin show the dates from today, and a moved session is refused', async ({ request }, info) => {
  const html = await (await request.get('/baku/events')).text();
  expect(html).toContain(`"@id":"https://ride2room.com/baku/events/leyli-and-majnun#s2"`);
  expect(html).toMatch(new RegExp(`leyli-and-majnun#s2"[^{}]*"startDate":"${LEYLI_2}T19:00`));
  expect(html).toContain(`id="day-${ahead(1)}"`);
  expect(await (await request.get('/baku/events.md')).text()).toContain(`${LEYLI_2} 19:00`);

  // Booked just after midnight in Baku with the date seen the evening before: refused, not booked on another date.
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const buyer = `ev-moved-${info.project.name}-${Date.now()}`;
  await db.insert(user).values({ id: buyer, name: buyer, email: `${buyer}@example.com`, emailVerified: true });
  const e = EVENTS.find((x) => x.id === 'leyli-and-majnun')!;
  const seat = hallSeats(e, 1).find((s) => !s.sampleTaken)!;
  const evening = new Date('2027-02-01T19:59:00Z'); // 23:59 in Baku
  const seen = sessionsOf(e, evening)[1]![0];
  const moved = createEventOrder(db, buyer, { event: e.id, session: 2, day: seen, seats: [seat.id] }, 'k-moved', new Date('2027-02-01T20:01:00Z'));
  await expect(moved).rejects.toMatchObject({ status: 409, code: 'session_moved' });
  const ok = await createEventOrder(db, buyer, { event: e.id, session: 2, day: seen, seats: [seat.id] }, 'k-same', evening);
  expect(ok.order.tickets[0]).toMatchObject({ day: seen });
});
