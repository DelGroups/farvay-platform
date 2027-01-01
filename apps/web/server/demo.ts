import { and, eq, inArray, lt, ne, sql } from 'drizzle-orm';
import { findRoad, price, type CarType, type Level, type Luggage } from '@/lib/transfers';
import type { Db } from './db';
import { booking, event, offer, partnerCar, partnerDriver, payment, provider, review, ride, transferRequest, user } from './db/schema';

/**
 * Demo activity (ADR 0039): believable, labelled rides, money and reviews for the sample car company "Demo Transfers",
 * so the company panel is not empty when the product is shown. On only with DEMO_ACTIVITY=1. Made-up travellers carry
 * user.demo = true: they never sign in or get email, real companies never see their requests, and real reports leave
 * them out. Unsetting DEMO_ACTIVITY removes every demo row at the next start (the one exception to append-only
 * history, because none of it ever happened).
 */

export const DEMO_COMPANY = 'demo-partner';
export const demoOn = () => process.env.DEMO_ACTIVITY === '1';

const PEOPLE = [
  'Anna Weber',
  'Marco Rossi',
  'Sara Lind',
  'Tom Baker',
  'Lea Martin',
  'Omar Haddad',
  'Yuki Tanaka',
  'Jonas Berg',
  'Clara Novak',
  'Peter Hall',
  'Aylin Demir',
  'Noah Evans',
];
const TRIPS: { from: string; to: string; car: CarType; level: Level; people: number; lug: Partial<Luggage> }[] = [
  { from: 'Baku airport', to: 'Fairmont Baku', car: 'sedan', level: 'economy', people: 2, lug: { large: 2, cabin: 1 } },
  { from: 'Nizami Street 41', to: 'Baku airport', car: 'sedan', level: 'comfort', people: 1, lug: { large: 1 } },
  { from: 'Baku airport', to: 'Sea Breeze Resort', car: 'van', level: 'comfort', people: 5, lug: { large: 3, medium: 2 } },
  { from: 'Old City, Double Gate', to: 'Gobustan', car: 'sedan', level: 'comfort', people: 3, lug: {} },
  { from: 'Baku airport', to: 'Fountain Square', car: 'sedan', level: 'economy', people: 2, lug: { medium: 2 } },
  { from: 'Fountain Square', to: 'Gabala', car: 'van', level: 'comfort', people: 6, lug: { large: 2, medium: 3, cabin: 2 } },
  { from: 'Sea Breeze Resort', to: 'Baku airport', car: 'sedan', level: 'economy', people: 2, lug: { large: 1, cabin: 2 } },
];
const CAR_FOR: Record<string, string> = { 'sedan.economy': 'demo-car-corolla', 'sedan.comfort': 'demo-car-camry', 'van.comfort': 'demo-car-vito' };
const DRIVERS = ['demo-driver-elvin', 'demo-driver-nigar', 'demo-driver-rauf'];
const WORDS = [
  'The driver was waiting with a sign and helped with the bags.',
  'Clean car, calm driving, right on time.',
  'Flight was late and the driver still waited. Thank you.',
  'Good ride to the hotel, the driver spoke English.',
  'Easy and friendly. Would book again.',
  'A little late at pickup, but a very good driver.',
];

/** A number from a text, the same every time: the demo looks the same on every run. */
function pick(seed: string, n: number) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Math.abs(h) % n;
}
const BAKU = 4 * 3600e3;
const bakuDay = (t: Date) => new Date(t.getTime() + BAKU).toISOString().slice(0, 10);
/** A moment on a Baku day, hours after midnight Baku time. */
const at = (ymd: string, hours: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) - BAKU + hours * 3600e3);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

type Item = { key: string; trip: number; person: number; pickup: Date; state: 'done' | 'assigned' | 'waiting' | 'open' };

/** What the demo holds right now: 20 days of finished rides, today's and the next two days' rides, and open requests. */
function plan(now: Date): Item[] {
  const today = bakuDay(now);
  const out: Item[] = [];
  for (let d = 20; d >= 1; d--) {
    const ymd = addDays(today, -d);
    const count = 1 + pick(ymd, 3);
    for (let k = 0; k < count; k++) out.push({ key: `${ymd}-${k}`, trip: pick(`${ymd}t${k}`, TRIPS.length), person: pick(`${ymd}p${k}`, PEOPLE.length), pickup: at(ymd, 7 + k * 5 + pick(`${ymd}h${k}`, 4)), state: 'done' });
  }
  // Today and the next two days, placed around the clock now so there is always something done, coming and to give out.
  const h = (n: number) => new Date(now.getTime() + n * 3600e3);
  const soon: [string, number, Item['state']][] = [
    ['a', -3, 'done'],
    ['b', 2, 'assigned'],
    ['c', 5, 'waiting'],
    ['d', 26, 'assigned'],
    ['e', 30, 'waiting'],
    ['f', 50, 'assigned'],
  ];
  for (const [k, hours, state] of soon) {
    const when = h(hours);
    when.setUTCMinutes(when.getUTCMinutes() < 30 ? 0 : 30, 0, 0);
    out.push({ key: `${today}-${k}`, trip: pick(`${today}t${k}`, TRIPS.length), person: pick(`${today}p${k}`, PEOPLE.length), pickup: when, state });
  }
  for (const [k, hours] of [['x', 20], ['y', 34], ['z', 60]] as const) {
    const when = h(hours);
    when.setUTCMinutes(0, 0, 0);
    out.push({ key: `${today}-${k}`, trip: pick(`${today}t${k}`, TRIPS.length), person: pick(`${today}p${k}`, PEOPLE.length), pickup: when, state: 'open' });
  }
  return out;
}

let lastRun = 0;

/** Makes sure the demo is there and current. Cheap to call: it runs at most every ten minutes per server. */
export async function ensureDemo(db: Db, now = new Date(), force = false) {
  if (!demoOn()) return false;
  if (!force && Date.now() - lastRun < 10 * 60e3) return false;
  lastRun = Date.now();
  const [co] = await db.select().from(provider).where(eq(provider.id, DEMO_COMPANY));
  if (!co || !co.sample) return false;
  const cars = new Set((await db.select({ id: partnerCar.id }).from(partnerCar).where(eq(partnerCar.providerId, DEMO_COMPANY))).map((c) => c.id));
  const drivers = new Set((await db.select({ id: partnerDriver.id }).from(partnerDriver).where(eq(partnerDriver.providerId, DEMO_COMPANY))).map((d) => d.id));

  await db
    .insert(user)
    .values(PEOPLE.map((name, i) => ({ id: `demo-traveller-${i}`, name, email: `traveller-${i}@demo.invalid`, emailVerified: false, demo: true })))
    .onConflictDoNothing();

  for (const it of plan(now)) {
    const t = TRIPS[it.trip]!;
    const car = CAR_FOR[`${t.car}.${t.level}`]!;
    const driver = DRIVERS[pick(it.key + 'd', DRIVERS.length)]!;
    if (!cars.has(car) || !drivers.has(driver)) continue;
    const road = findRoad(t.from, t.to);
    const total = (road && price(road, t.car, t.level)) || 30;
    const customerId = `demo-traveller-${it.person}`;
    const id = `demo-${it.key}`;
    const asked = new Date(it.pickup.getTime() - (26 + pick(it.key + 'a', 48)) * 3600e3);
    const luggage: Luggage = { cabin: 0, medium: 0, large: 0, xl: 0, special: [], ...t.lug };
    const bags = luggage.cabin + luggage.medium + luggage.large + luggage.xl;
    const ref = `RQ-D${it.key.replace(/-/g, '').slice(2)}`.toUpperCase();
    const open = it.state === 'open';
    await db
      .insert(transferRequest)
      .values({
        id,
        ref,
        customerId,
        fromPlace: t.from,
        toPlace: t.to,
        pickupAt: it.pickup,
        car: t.car,
        level: t.level,
        people: t.people,
        bags,
        luggage,
        childSeats: { baby: 0, toddler: 0, booster: 0 },
        flight: /airport/i.test(t.from) ? `J2 ${8 + pick(it.key + 'f', 90)}` : null,
        offersCloseAt: new Date(it.pickup.getTime() - 2 * 3600e3),
        status: open ? 'open' : 'booked',
        createdAt: asked,
      })
      .onConflictDoNothing();
    const ev = async (n: number, entity: string, entityId: string, type: string, actor: string, when: Date, data: Record<string, unknown> = {}) =>
      db
        .insert(event)
        .values({ id: `${id}-ev${n}`, entity, entityId, type, actor, data: { ...data, demo: true }, at: when })
        .onConflictDoNothing();
    await ev(0, 'request', id, 'request.created', `user:${customerId}`, asked);
    if (open) continue;

    const offered = new Date(asked.getTime() + (20 + pick(it.key + 'o', 90)) * 60e3);
    const booked = new Date(offered.getTime() + (30 + pick(it.key + 'b', 240)) * 60e3);
    const oid = `${id}-o`;
    const bid = `${id}-b`;
    const carRow = car === 'demo-car-vito' ? ['Mercedes-Benz Vito', 2021] : car === 'demo-car-camry' ? ['Toyota Camry', 2022] : ['Toyota Corolla', 2020];
    await db
      .insert(offer)
      .values({
        id: oid,
        requestId: id,
        providerId: DEMO_COMPANY,
        totalMinor: total * 100,
        currency: 'AZN',
        carModel: carRow[0] as string,
        carYear: carRow[1] as number,
        freeWaitMinutes: /airport/i.test(t.from) ? 60 : 15,
        freeCancelUntil: new Date(it.pickup.getTime() - 24 * 3600e3),
        visibleAt: offered,
        expiresAt: new Date(it.pickup.getTime() - 2 * 3600e3),
        status: 'taken',
        createdAt: offered,
      })
      .onConflictDoNothing();
    await ev(1, 'offer', oid, 'offer.sent', `user:demo-owner`, offered, { totalMinor: total * 100 });
    const person = PEOPLE[it.person]!;
    await db
      .insert(booking)
      .values({
        id: bid,
        ref: `RB-D${it.key.replace(/-/g, '').slice(2)}`.toUpperCase(),
        customerId,
        requestId: id,
        offerId: oid,
        totalMinor: total * 100,
        currency: 'AZN',
        passengerName: person,
        passengerPhone: `+1 202 555 01${String(10 + it.person).padStart(2, '0')}`,
        holdUntil: new Date(booked.getTime() + 15 * 60e3),
        status: 'paid',
        luggageConfirmedAt: it.state === 'waiting' && pick(it.key, 2) ? null : booked,
        createdAt: booked,
      })
      .onConflictDoNothing();
    await ev(2, 'booking', bid, 'booking.held', `user:${customerId}`, booked, { offerId: oid });
    await db
      .insert(payment)
      .values({ id: `${id}-p`, bookingId: bid, gateway: 'sandbox', amountMinor: total * 100, currency: 'AZN', idempotencyKey: `${id}-p`, status: 'succeeded', createdAt: booked })
      .onConflictDoNothing();
    await ev(3, 'booking', bid, 'booking.paid', `user:${customerId}`, new Date(booked.getTime() + 2 * 60e3));
    if (it.state === 'waiting') continue;
    const given = new Date(Math.min(booked.getTime() + 3 * 3600e3, it.pickup.getTime() - 3600e3));
    await db
      .insert(ride)
      .values({ bookingId: bid, providerId: DEMO_COMPANY, carId: car, driverId: driver, step: 'assigned', pin: String(1000 + pick(it.key + 'pin', 9000)), updatedAt: given })
      .onConflictDoNothing();
    await ev(4, 'booking', bid, 'booking.ride_assigned', 'user:demo-owner', given, { carId: car, driverId: driver });
  }
  await finishPast(db, now);
  // The window moves on: demo rides older than 21 days go, so the panel's lists and totals stay the same size.
  await removeDemo(db, new Date(now.getTime() - 21 * 864e5));
  return true;
}

/** Demo rides whose time has passed are finished (a driver, the ride done, and sometimes a review). */
async function finishPast(db: Db, now: Date) {
  const due = await db
    .select({ b: booking, r: transferRequest })
    .from(booking)
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .innerJoin(user, eq(user.id, booking.customerId))
    .where(and(eq(user.demo, true), eq(booking.status, 'paid'), lt(transferRequest.pickupAt, new Date(now.getTime() - 90 * 60e3))));
  for (const { b, r } of due) {
    const id = r.id;
    const t = TRIPS.find((x) => x.from === r.fromPlace && x.to === r.toPlace);
    const car = CAR_FOR[`${r.car}.${r.level}`] ?? 'demo-car-corolla';
    const driver = DRIVERS[pick(id + 'd', DRIVERS.length)]!;
    const [has] = await db.select().from(ride).where(eq(ride.bookingId, b.id));
    if (!has) {
      await db.insert(ride).values({ bookingId: b.id, providerId: DEMO_COMPANY, carId: car, driverId: driver, step: 'assigned', pin: '4817', updatedAt: r.pickupAt }).onConflictDoNothing();
      await db
        .insert(event)
        .values({ id: `${id}-ev4`, entity: 'booking', entityId: b.id, type: 'booking.ride_assigned', actor: 'user:demo-owner', data: { demo: true }, at: new Date(r.pickupAt.getTime() - 3600e3) })
        .onConflictDoNothing();
    }
    const minutes = (t && findRoad(t.from, t.to)?.minutes) || 40;
    const steps: [string, number][] = [
      ['on_way', -40],
      ['arrived', -5],
      ['on_board', 2],
      ['done', minutes + 4],
    ];
    for (const [i, [step, off]] of steps.entries())
      await db
        .insert(event)
        .values({ id: `${id}-ev${5 + i}`, entity: 'booking', entityId: b.id, type: `booking.ride_${step}`, actor: 'user:demo-driver', data: { demo: true }, at: new Date(r.pickupAt.getTime() + off * 60e3) })
        .onConflictDoNothing();
    await db.update(ride).set({ step: 'done', updatedAt: new Date(r.pickupAt.getTime() + (minutes + 4) * 60e3) }).where(eq(ride.bookingId, b.id));
    await db.update(booking).set({ status: 'completed' }).where(eq(booking.id, b.id));
    if (pick(id + 'rv', 3) !== 0)
      await db
        .insert(review)
        .values({
          bookingId: b.id,
          providerId: DEMO_COMPANY,
          customerId: b.customerId,
          stars: pick(id + 's', 5) === 0 ? 4 : 5,
          text: WORDS[pick(id + 'w', WORDS.length)]!,
          checkedAt: new Date(r.pickupAt.getTime() + 20 * 3600e3),
          createdAt: new Date(r.pickupAt.getTime() + 18 * 3600e3),
        })
        .onConflictDoNothing();
  }
  // Requests nobody was given in time are closed.
  await db
    .update(transferRequest)
    .set({ status: 'expired' })
    .where(and(eq(transferRequest.status, 'open'), lt(transferRequest.offersCloseAt, now), inArray(transferRequest.customerId, PEOPLE.map((_, i) => `demo-traveller-${i}`))));
}

/**
 * With DEMO_ACTIVITY unset: every demo row goes (they are not history: none of it happened). With `before`, only demo
 * rides older than that go, so the demo window moves on instead of growing. Only the sample company's own offers and
 * events marked demo are deleted; a request that somehow carries another company's offer is left for a person to look at.
 */
export async function removeDemo(db: Db, before?: Date) {
  const ids = (await db.select({ id: user.id }).from(user).where(eq(user.demo, true))).map((u) => u.id);
  if (!ids.length) return 0;
  const all = await db
    .select({ id: transferRequest.id })
    .from(transferRequest)
    .where(and(inArray(transferRequest.customerId, ids), before ? lt(transferRequest.pickupAt, before) : undefined));
  const mixed = all.length
    ? new Set(
        (
          await db
            .select({ r: offer.requestId })
            .from(offer)
            .where(and(inArray(offer.requestId, all.map((r) => r.id)), ne(offer.providerId, DEMO_COMPANY)))
        ).map((o) => o.r),
      )
    : new Set<string>();
  const reqs = all.map((r) => r.id).filter((r) => !mixed.has(r));
  if (mixed.size) console.warn(`demo: ${mixed.size} demo request(s) carry another company's offer and were kept; a person should look`);
  const ofs = reqs.length ? (await db.select({ id: offer.id }).from(offer).where(and(inArray(offer.requestId, reqs), eq(offer.providerId, DEMO_COMPANY)))).map((o) => o.id) : [];
  const bks = ofs.length ? (await db.select({ id: booking.id }).from(booking).where(inArray(booking.offerId, ofs))).map((b) => b.id) : [];
  const demoEvent = (entity: string, list: string[]) => and(eq(event.entity, entity), inArray(event.entityId, list), sql`${event.data}->>'demo' = 'true'`);
  await db.transaction(async (tx) => {
    if (bks.length) {
      await tx.delete(review).where(inArray(review.bookingId, bks));
      await tx.delete(ride).where(inArray(ride.bookingId, bks));
      await tx.delete(payment).where(inArray(payment.bookingId, bks));
      await tx.delete(event).where(demoEvent('booking', bks));
      await tx.delete(booking).where(inArray(booking.id, bks));
    }
    if (ofs.length) {
      await tx.delete(event).where(demoEvent('offer', ofs));
      await tx.delete(offer).where(inArray(offer.id, ofs));
    }
    if (reqs.length) {
      await tx.delete(event).where(demoEvent('request', reqs));
      await tx.delete(transferRequest).where(inArray(transferRequest.id, reqs));
    }
    if (!before && !mixed.size) await tx.delete(user).where(and(eq(user.demo, true), inArray(user.id, ids)));
  });
  return reqs.length;
}

/** Made-up travellers (ADR 0039): their requests reach only sample companies. */
export async function isDemoCustomer(db: Db, customerId: string) {
  const [u] = await db.select({ demo: user.demo }).from(user).where(eq(user.id, customerId));
  return !!u?.demo;
}
