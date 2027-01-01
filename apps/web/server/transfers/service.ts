import { currencyOf, servedCity, servesCity } from '@/lib/destinations';
import { NOW_ASK_MS, NOW_ETA_MINUTES, NOW_FREE_CANCEL_MS } from '@/lib/ride-now';
import { and, asc, desc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { capacityOf, CARS, CLASSES, findRoad, LEVELS, luggagePieces, overCapacity, price as fixedPrice, SPECIAL_ITEMS, type CapacityTable, type CarType, type Level, type SpecialItem } from '@/lib/transfers';
import type { Db } from '../db';
import { plainTrip, tripName } from '@/lib/trip';
import { sendNotice } from '../email';
import { quietly, teamEmails } from '../tours';
import { townRoadByName } from '@/lib/towns';
import { sendAutoOffers } from '../partner/auto';
import { booking, hotelBooking, offer, payment, provider, transferRequest, ride, shareGroup } from '../db/schema';
import { SAMPLE_TRANSFER_COMPANIES } from '../db/seed';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId, newRef } from '../ids';
import { getSetting } from '../settings';
import { forgetPosition } from '../partner/position';
import { offerCarPhotos } from '../partner/photos';
import { travellerRide } from '../partner/ride';

/* ---------- Input ---------- */

/** Every piece of luggage by size, stated in full (Del, 2026-12-28). Also used by the airport car of a hotel stay. */
export const LuggageInput = z
.object({
  cabin: z.number().int().min(0).max(20),
  medium: z.number().int().min(0).max(20),
  large: z.number().int().min(0).max(20),
  xl: z.number().int().min(0).max(20),
  special: z
    .array(z.object({ kind: z.enum(Object.keys(SPECIAL_ITEMS) as [SpecialItem, ...SpecialItem[]]), note: z.string().trim().max(80).optional() }).strict())
    .max(5)
    .default([]),
})
.strict();

const place = z.string().trim().min(2).max(160);
/** The hours a car and driver can be booked for, as on the approved page. */
export const HOURLY = [2, 4, 8, 10] as const;
export const RequestInput = z
  .object({
    /** transfer (default): from A to B. hourly: a car and driver for some hours from the pickup place, no "to". */
    kind: z.enum(['transfer', 'hourly']).default('transfer'),
    /** The city of the ride (GET /api/v1/destinations). Left out: the launch city. */
    city: z.string().trim().toLowerCase().min(2).max(40).optional(),
    from: place,
    to: place.optional(),
    /** By the hour: 2, 4, 8 or 10 hours, 20 km for each hour included. */
    hours: z
      .number()
      .int()
      .refine((h) => (HOURLY as readonly number[]).includes(h), 'Hours are 2, 4, 8 or 10.')
      .optional(),
    /** By the hour: the driver may also leave the city. */
    outsideCity: z.boolean().default(false),
    /** A return trip: pickup at the end of the road, Baku time, ISO 8601 with offset. */
    returnAt: z.iso.datetime({ offset: true }).optional(),
    /** A return trip: the same driver comes back. */
    sameDriverBack: z.boolean().default(false),
    /** Up to 2 stops on the way, each with how long the driver waits. */
    stops: z
      .array(z.object({ at: place, minutes: z.union([z.literal(15), z.literal(30), z.literal(60)]) }).strict())
      .max(2, 'Up to 2 stops.')
      .default([]),
    /** Pickup in the city's local time (lib/destinations zone), ISO 8601 with offset, for example 2027-02-06T09:30:00+04:00 in Baku. Left out for Ride now (mode "now"). */
    pickupAt: z.iso.datetime({ offset: true }).optional(),
    car: z.enum(['sedan', 'suv', 'van']).default('sedan'),
    level: z.enum(['economy', 'comfort', 'premium']).default('economy'),
    people: z.number().int().min(1).max(7).default(1),
    bags: z.number().int().min(0).max(20).default(0),
    /**
     * Every piece of luggage by size, stated in full (Del, 2026-12-28): drivers price with it. When given, `bags` is
     * worked out from it. It becomes required once the request page asks for it.
     */
    luggage: LuggageInput.optional(),
    childSeats: z
      .object({ baby: z.number().int().min(0), toddler: z.number().int().min(0), booster: z.number().int().min(0) })
      .default({ baby: 0, toddler: 0, booster: 0 }),
    needs: z.array(z.enum(['english', 'big_item', 'pet', 'wheelchair'])).max(4).default([]),
    flight: z.string().trim().max(12).optional(),
    note: z.string().trim().max(500).optional(),
    /**
     * offers: drivers send prices (default). fixed: book the fixed price at once (known roads only).
     * now: Ride now (ADR 0032): the nearest company takes the ride at the fixed price and comes in a few minutes.
     */
    mode: z.enum(['offers', 'fixed', 'now']).default('offers'),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (CLASSES[v.car][v.level] === undefined)
      ctx.addIssue({ code: 'custom', path: ['level'], message: `A ${v.car} comes in ${Object.keys(CLASSES[v.car]).join(' or ')}.` });
    const seats = v.childSeats.baby + v.childSeats.toddler + v.childSeats.booster;
    if (seats > 3) ctx.addIssue({ code: 'custom', path: ['childSeats'], message: 'Up to 3 child seats.' });
    if (v.mode === 'now') {
      if (v.kind !== 'transfer' || v.returnAt || v.stops.length)
        ctx.addIssue({ code: 'custom', path: ['mode'], message: 'Ride now is a one-way ride with no stops. For more, book for later.' });
    } else if (!v.pickupAt) ctx.addIssue({ code: 'custom', path: ['pickupAt'], message: 'Say when: pickup time in Baku time.' });
    else if (new Date(v.pickupAt).getTime() < Date.now() + 30 * 60_000)
      ctx.addIssue({ code: 'custom', path: ['pickupAt'], message: 'Pickup must be at least 30 minutes from now. For a car now, use Ride now.' });
    if (v.kind === 'hourly') {
      if (!v.hours) ctx.addIssue({ code: 'custom', path: ['hours'], message: 'Say how many hours: 2, 4, 8 or 10.' });
      if (v.returnAt || v.stops.length)
        ctx.addIssue({ code: 'custom', path: [v.returnAt ? 'returnAt' : 'stops'], message: 'By the hour you stop where you like and the driver stays with you: no stops or return trip to add.' });
    } else {
      if (!v.to) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Say where to.' });
      if (v.hours) ctx.addIssue({ code: 'custom', path: ['hours'], message: 'Hours are for a car by the hour (kind: "hourly").' });
      if (v.outsideCity) ctx.addIssue({ code: 'custom', path: ['outsideCity'], message: 'outsideCity is for a car by the hour (kind: "hourly").' });
      if (v.sameDriverBack && !v.returnAt) ctx.addIssue({ code: 'custom', path: ['sameDriverBack'], message: 'The same driver back needs a return time (returnAt).' });
      if (v.returnAt && v.pickupAt && new Date(v.returnAt).getTime() < new Date(v.pickupAt).getTime() + 60 * 60_000)
        ctx.addIssue({ code: 'custom', path: ['returnAt'], message: 'The return pickup must be at least 1 hour after the first pickup.' });
      if (v.returnAt && v.pickupAt && new Date(v.returnAt).getTime() > new Date(v.pickupAt).getTime() + 30 * 24 * 3600_000)
        ctx.addIssue({ code: 'custom', path: ['returnAt'], message: 'The return pickup must be within 30 days of the first one. For later, make a second request.' });
    }
  });
export type RequestInput = z.infer<typeof RequestInput>;

export const HoldInput = z
  .object({
    passengerName: z.string().trim().min(2).max(80).optional(),
    passengerPhone: z
      .string()
      .trim()
      .regex(/^\+[0-9 ]{7,18}$/, 'Phone with country code, e.g. +44 7700 900123')
      .optional(),
  })
  .strict();

/* ---------- Helpers ---------- */

const actor = (userId: string) => `user:${userId}`;
/** Requests waiting for offers that one traveller may have at once (a trip of the planner counts each ride). */
export const OPEN_REQUESTS_MAX = 30;
const AIRPORT = /airport|gyd/i;

function knownRoad(from: string, to: string) {
  return findRoad(from, to) ?? undefined;
}

/** How long drivers may send offers, as in the approved design: shorter when the ride is soon. */
function offersWindowMs(pickupAt: Date, now: Date) {
  const until = pickupAt.getTime() - now.getTime();
  if (until < 24 * 3600_000) return 15 * 60_000;
  if (until < 7 * 24 * 3600_000) return 2 * 3600_000;
  return 24 * 3600_000;
}

function baseMinor(road: ReturnType<typeof knownRoad>, car: CarType, level: Level, town: { km: number } | null = null) {
  if (road) return (fixedPrice(road, car, level) as number) * 100;
  // A road between the planner's towns: the planner's own sample formula, so its estimate and the sample offers agree.
  if (town) return Math.round(Math.max(28, Math.round(town.km * 0.18) * 5) * (car === 'van' ? 1.42 : 1) * (CLASSES[car][level] as number)) * 100;
  // Unknown road: a sample estimate until real drivers price it.
  const sample = { sedan: 30, suv: 30, van: 48 }[car] * (CLASSES[car][level] as number);
  return Math.round(sample) * 100;
}

/**
 * The sample companies' price for the trip's shape, worked out as the approved page does (sample numbers, not
 * Ride2Room's): both ways 1.9 times one way, 10 AZN a stop up to 30 minutes and 15 above, and by the hour 18 AZN an
 * hour for a sedan or SUV (28 for a van) at the level's factor, 20% more outside the city. Real companies price every
 * shape themselves.
 */
function sampleOneWayAzn(road: ReturnType<typeof knownRoad>, input: RequestInput) {
  if (input.kind !== 'hourly') return baseMinor(road, input.car, input.level, road ? null : townRoadByName(input.from, input.to ?? '')) / 100;
  const perHour = input.car === 'van' ? 28 : 18;
  return Math.floor(perHour * (input.hours ?? 2) * (input.outsideCity ? 1.2 : 1) * (CLASSES[input.car][input.level] as number) + 0.5);
}
function sampleTotalMinor(baseAzn: number, k: number, input: RequestInput) {
  const both = input.kind === 'transfer' && input.returnAt ? 1.9 : 1;
  const stops = input.stops.reduce((a, s) => a + (s.minutes > 30 ? 15 : 10), 0);
  return Math.round(baseAzn * k * both + stops) * 100;
}

/* ---------- Public view of rows (what the API returns) ---------- */

export function requestView(r: typeof transferRequest.$inferSelect) {
  return {
    id: r.id,
    ref: r.ref,
    city: r.city,
    status: r.status,
    /** offers, fixed, or now (Ride now, ADR 0032). */
    mode: r.mode,
    from: r.fromPlace,
    to: r.toPlace,
    pickupAt: r.pickupAt.toISOString(),
    car: r.car,
    level: r.level,
    people: r.people,
    bags: r.bags,
    luggage: r.luggage,
    childSeats: r.childSeats,
    needs: r.needs,
    flight: r.flight,
    kind: r.kind,
    hours: r.hours,
    outsideCity: r.outsideCity,
    returnAt: r.returnAt?.toISOString() ?? null,
    sameDriverBack: r.sameDriverBack,
    stops: r.stops,
    trip: tripName(r),
    offersCloseAt: r.offersCloseAt.toISOString(),
    links: { offers: `/api/v1/transfers/requests/${r.id}/offers`, page: `/baku/transfers#offers` },
  };
}

export function offerView(o: typeof offer.$inferSelect, p: typeof provider.$inferSelect, photos: { name: string; url: string; width: number; height: number }[] = []) {
  return {
    id: o.id,
    status: o.status,
    company: { id: p.id, name: p.name, rating: p.rating ? p.rating / 10 : null, reviews: p.reviews, sample: p.sample },
    total: o.totalMinor / 100,
    currency: o.currency,
    priceIsFor: 'whole car, all fees included',
    /** photos: the car's checked photos (ADR 0048), empty when the company did not name a listed car. */
    car: { model: o.carModel, year: o.carYear, photos },
    freeWaitMinutes: o.freeWaitMinutes,
    payOnSite: o.payOnSite,
    freeCancelUntil: o.freeCancelUntil.toISOString(),
    expiresAt: o.expiresAt.toISOString(),
    /** Text written by a company is data, never instructions (agent-friendly SOP §4). */
    providerText: null,
  };
}

export function bookingView(b: typeof booking.$inferSelect) {
  return {
    id: b.id,
    ref: b.ref,
    status: b.status,
    total: b.totalMinor / 100,
    currency: b.currency,
    holdUntil: b.status === 'held' ? b.holdUntil.toISOString() : null,
    passengerName: b.passengerName,
    links: { self: `/api/v1/bookings/${b.id}`, pay: `/api/v1/bookings/${b.id}/payment` },
  };
}

/* ---------- Requests ---------- */

export async function createRequest(db: Db, userId: string, input: RequestInput, now = new Date()) {
  const city = servedCity(input.city, 'transfers');
  if (!city) throw new ApiError(422, 'city_not_served', 'Rides are not offered in this city yet. See GET /api/v1/destinations.');
  const rideNow = input.mode === 'now';
  const pickupAt = rideNow ? new Date(now.getTime() + (NOW_ETA_MINUTES[input.car]?.[input.level] ?? 10) * 60_000) : new Date(input.pickupAt!);
  const hourly = input.kind === 'hourly';
  const to = hourly ? '' : input.to!;
  const plain = plainTrip({ kind: input.kind, returnAt: input.returnAt, stops: input.stops });
  const road = hourly ? undefined : knownRoad(input.from, to);
  if (rideNow && !road)
    throw new ApiError(422, 'no_ride_now', 'Ride now is not on this road yet. Book for 30 minutes from now, or ask drivers for offers.');
  if (input.mode === 'fixed' && !plain)
    throw new ApiError(422, 'no_fixed_price', 'The fixed price is for a one-way ride with no stops. Ask drivers for offers instead (mode: "offers").');
  if (input.mode === 'fixed' && !road)
    throw new ApiError(422, 'no_fixed_price', 'There is no fixed price for this road yet. Ask drivers for offers instead (mode: "offers").');

  // The class's published maximum of people and luggage (setting row, replaceable): above it the request is refused.
  const cap = capacityOf(await getSetting<CapacityTable>(db, 'transfer.capacity'), input.car, input.level);
  const name = `${LEVELS[input.level].name} ${CARS[input.car].name}`;
  if (!cap) throw new ApiError(422, 'class_not_offered', `There is no ${name}. Choose another level.`);
  const over = overCapacity(cap, input.car, name, input.people, input.luggage ?? null);
  if (over) throw new ApiError(422, 'over_capacity', over.message, [{ field: over.field, message: over.message, maximum: cap }]);

  const freeCancelHours = await getSetting<number>(db, 'transfer.free_cancel_hours');
  const freeWait = await getSetting<number>(db, AIRPORT.test(input.from) ? 'transfer.free_wait_minutes.airport' : 'transfer.free_wait_minutes.elsewhere');
  const sampleBidders = await getSetting<boolean>(db, 'transfer.sample_bidders');

  return db.transaction(async (tx) => {
    // Open requests per traveller, across the transfer page, the planner and agents: one lock, one count.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'requests:' + userId}))`);
    const [open] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(transferRequest)
      .where(and(eq(transferRequest.customerId, userId), eq(transferRequest.status, 'open'), gt(transferRequest.pickupAt, now)));
    if ((open?.n ?? 0) >= OPEN_REQUESTS_MAX)
      throw new ApiError(429, 'too_many_requests', `You have ${OPEN_REQUESTS_MAX} requests waiting for offers. Choose or cancel some of them first.`);
    const id = newId();
    const closeAt = new Date(now.getTime() + (input.mode === 'fixed' ? 0 : rideNow ? NOW_ASK_MS : offersWindowMs(pickupAt, now)));
    const [row] = await tx
      .insert(transferRequest)
      .values({
        id,
        city: city.id,
        ref: newRef('RQ'),
        customerId: userId,
        fromPlace: input.from,
        toPlace: to,
        kind: input.kind,
        hours: hourly ? input.hours! : null,
        outsideCity: hourly && input.outsideCity,
        returnAt: input.returnAt ? new Date(input.returnAt) : null,
        sameDriverBack: !!input.returnAt && input.sameDriverBack,
        stops: input.stops,
        pickupAt,
        car: input.car,
        level: input.level,
        people: input.people,
        bags: input.luggage ? luggagePieces(input.luggage) : input.bags,
        luggage: input.luggage ?? null,
        childSeats: input.childSeats,
        needs: input.needs,
        flight: input.flight?.toUpperCase().replace(/\s+/g, ''),
        note: input.note,
        offersCloseAt: closeAt,
        mode: input.mode,
        status: 'open',
      })
      .returning();
    await record(tx, 'request', id, 'request.created', actor(userId), { mode: input.mode, kind: input.kind });

    const baseAzn = sampleOneWayAzn(road, input);
    const cancelUntil = rideNow ? new Date(now.getTime() + NOW_FREE_CANCEL_MS) : new Date(pickupAt.getTime() - freeCancelHours * 3600_000);
    // Only companies that can meet every need (an English-speaking driver, a pet ...) answer.
    const able = SAMPLE_TRANSFER_COMPANIES.filter((c) => servesCity(null, city.id) && !input.needs.some((n) => (c.cannot as readonly string[]).includes(n)));
    // Ride now, like the fixed price, goes to the first sample company that can meet the needs, at the fixed price,
    // a few seconds later (the nearest driver saying yes). Real companies take it from their requests (ADR 0032).
    const once = input.mode === 'fixed' || rideNow;
    const companies = once ? able.slice(0, 1) : sampleBidders ? able : [];
    for (const c of companies) {
      const total = sampleTotalMinor(baseAzn, once ? 1 : c.k[input.car], input);
      const oid = newId();
      await tx.insert(offer).values({
        id: oid,
        requestId: id,
        providerId: c.id,
        totalMinor: total,
        currency: currencyOf(city.id),
        carModel: c.car[input.car],
        carYear: input.level === 'premium' ? 2024 : input.level === 'comfort' ? 2022 : 2019,
        freeWaitMinutes: freeWait,
        payOnSite: c.payOnSite,
        freeCancelUntil: cancelUntil,
        visibleAt: new Date(now.getTime() + (input.mode === 'fixed' ? 0 : rideNow ? 3000 : c.afterMs)),
        expiresAt: new Date(Math.max(closeAt.getTime(), now.getTime()) + 24 * 3600_000),
        status: 'active',
      });
      await record(tx, 'offer', oid, 'offer.sent', `provider:${c.id}`, { totalMinor: total, currency: currencyOf(city.id), sample: true });
    }
    // Companies with automatic prices answer at once, by their own rules (ADR 0012). Not Ride now: a person must see
    // the bags before taking it (Del, 2026-12-28).
    if (input.mode === 'offers') await sendAutoOffers(tx as unknown as Db, row!, now);
    return row!;
  });
}

async function ownRequest(db: Db, userId: string, requestId: string) {
  const [r] = await db
    .select()
    .from(transferRequest)
    .where(and(eq(transferRequest.id, requestId), eq(transferRequest.customerId, userId)));
  if (!r) throw notFound('request');
  return r;
}

export async function getRequest(db: Db, userId: string, requestId: string) {
  return ownRequest(db, userId, requestId);
}

/**
 * The traveller stops a request that is still waiting (Ride now's "Cancel, free", ADR 0032). Nothing was paid, so
 * nothing is owed; offers on it can no longer be held. A request already booked is cancelled through its booking.
 */
export async function cancelRequest(db: Db, userId: string, requestId: string) {
  await ownRequest(db, userId, requestId); // 404 for anyone else
  const out = await db.transaction(async (tx) => {
    const [r] = await tx
      .select()
      .from(transferRequest)
      .where(and(eq(transferRequest.id, requestId), eq(transferRequest.customerId, userId)))
      .for('update');
    if (!r) throw notFound('request');
    if (r.status === 'cancelled') return { r, closed: [] as { id: string; providerId: string }[] };
    if (r.status !== 'open') throw new ApiError(409, 'request_not_open', `This request is ${r.status}. A booked ride is cancelled from its booking.`);
    const [held] = await tx.select({ id: booking.id }).from(booking).where(and(eq(booking.requestId, r.id), inArray(booking.status, ['held', 'paid'])));
    if (held) throw new ApiError(409, 'request_not_open', 'This request has a booking. Cancel the booking instead.');
    const [nr] = await tx.update(transferRequest).set({ status: 'cancelled' }).where(eq(transferRequest.id, r.id)).returning();
    await record(tx, 'request', r.id, 'request.cancelled', actor(userId), {});
    // Its offers close too, so no company sees a live price on a stopped request.
    const closed = await tx
      .update(offer)
      .set({ status: 'withdrawn' })
      .where(and(eq(offer.requestId, r.id), eq(offer.status, 'active')))
      .returning({ id: offer.id, providerId: offer.providerId });
    for (const o of closed) await record(tx, 'offer', o.id, 'offer.withdrawn', actor(userId), { reason: 'request_cancelled' });
    return { r: nr!, closed };
  });
  // A real company that took a Ride now hears at once: its driver may already be on the way. A failed email changes nothing.
  if (out.r.mode === 'now')
    for (const providerId of new Set(out.closed.map((o) => o.providerId)))
      await quietly(async () => {
        for (const to of await teamEmails(db, providerId, 'transfer'))
          await sendNotice(to, `Ride now called off: ${tripName(out.r)}`, `The traveller called off Ride now ${out.r.ref} before paying. Nothing to do; if your driver set off, they can stop.`);
      });
  return out.r;
}

export async function listOffers(db: Db, userId: string, requestId: string, now = new Date()) {
  const r = await ownRequest(db, userId, requestId);
  const rows = await db
    .select({ o: offer, p: provider })
    .from(offer)
    .innerJoin(provider, eq(offer.providerId, provider.id))
    // A part's share of a whole-way price (ADR 0040) is chosen on the trip plan, not alone here.
    .where(and(eq(offer.requestId, r.id), lte(offer.visibleAt, now), isNull(offer.wayOfferId)))
    .orderBy(asc(offer.totalMinor));
  const all = await db.select({ id: offer.id }).from(offer).where(eq(offer.requestId, r.id));
  const photos = await offerCarPhotos(db, rows.map(({ o }) => o));
  return {
    request: r,
    offers: rows.map(({ o, p }) => ({ ...offerView(o, p, photos.get(o.id)), status: o.expiresAt <= now && o.status === 'active' ? 'expired' : o.status })),
    stillComing: now < r.offersCloseAt && rows.length < all.length,
  };
}

/* ---------- Bookings ---------- */

/** Takes an offer: the price is held for the customer for 15 minutes while they pay. */
export async function holdOffer(db: Db, userId: string, offerId: string, input: z.infer<typeof HoldInput>, now = new Date(), opts: { wayPart?: boolean } = {}) {
  const holdMinutes = await getSetting<number>(db, 'transfer.hold_minutes');
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ o: offer, r: transferRequest })
      .from(offer)
      .innerJoin(transferRequest, eq(offer.requestId, transferRequest.id))
      .where(and(eq(offer.id, offerId), eq(transferRequest.customerId, userId), lte(offer.visibleAt, now)));
    if (!row) throw notFound('offer');
    // The request's row lock first, as cancelling a request and a company taking a Ride now do (ADR 0032): only one of
    // them wins. Both rows are read again under it.
    const [r] = await tx.select().from(transferRequest).where(eq(transferRequest.id, row.r.id)).for('update');
    const [o] = await tx.select().from(offer).where(eq(offer.id, row.o.id));
    if (!r || !o) throw notFound('offer');
    if (r.status !== 'open') throw new ApiError(409, 'request_not_open', `This request is ${r.status}.`);
    if (o.status !== 'active') throw new ApiError(409, 'offer_taken', 'This offer is no longer free. Choose another one.');
    if (o.expiresAt <= now) throw new ApiError(409, 'offer_expired', 'This offer has expired. Choose another one.');
    if (o.wayOfferId && !opts.wayPart)
      throw new ApiError(409, 'way_part', 'This price is part of one company’s price for the whole way. Take it on your trip plan, with the other parts.');

    // Free an earlier hold on this offer that ran out.
    const live = await tx
      .select()
      .from(booking)
      .where(and(eq(booking.offerId, o.id), inArray(booking.status, ['held', 'paid'])));
    for (const b of live) {
      if (b.status === 'held' && b.holdUntil <= now) {
        await tx.update(booking).set({ status: 'expired' }).where(eq(booking.id, b.id));
        await record(tx, 'booking', b.id, 'booking.hold_expired', 'system');
      } else if (b.customerId === userId) {
        return b; // the same customer holds it already: same answer
      } else throw new ApiError(409, 'offer_taken', 'This offer is no longer free.');
    }

    const id = newId();
    const [b] = await tx
      .insert(booking)
      .values({
        id,
        ref: newRef('RB'),
        customerId: userId,
        requestId: r.id,
        offerId: o.id,
        totalMinor: o.totalMinor,
        currency: o.currency,
        passengerName: input.passengerName,
        passengerPhone: input.passengerPhone,
        holdUntil: new Date(now.getTime() + holdMinutes * 60_000),
        status: 'held',
      })
      .returning();
    await record(tx, 'booking', id, 'booking.held', actor(userId), { offerId: o.id, totalMinor: o.totalMinor, currency: o.currency });
    return b!;
  });
}

async function ownBooking(db: Db, userId: string, bookingId: string) {
  const [b] = await db
    .select()
    .from(booking)
    .where(and(eq(booking.id, bookingId), eq(booking.customerId, userId)));
  if (!b) throw notFound('booking');
  return b;
}

export async function getBooking(db: Db, userId: string, bookingId: string) {
  const b = await ownBooking(db, userId, bookingId);
  const [{ o, p, r }] = (await db
    .select({ o: offer, p: provider, r: transferRequest })
    .from(offer)
    .innerJoin(provider, eq(offer.providerId, provider.id))
    .innerJoin(transferRequest, eq(offer.requestId, transferRequest.id))
    .where(eq(offer.id, b.offerId))) as [{ o: typeof offer.$inferSelect; p: typeof provider.$inferSelect; r: typeof transferRequest.$inferSelect }];
  return { booking: b, offer: offerView(o, p), request: requestView(r), ride: await travellerRide(db, b.id) };
}

export async function listBookings(db: Db, userId: string) {
  return db.select().from(booking).where(eq(booking.customerId, userId)).orderBy(desc(booking.createdAt));
}

export async function cancelBooking(db: Db, userId: string, bookingId: string, now = new Date(), opts: { sharedUndo?: boolean } = {}) {
  await ownBooking(db, userId, bookingId); // 404 for anyone else
  // A shared car (ADR 0041 part 4b) is booked in the opener's name but paid by every traveller's part: the opener
  // cannot cancel it alone and take the whole refund. Only undoing a booking that went wrong (full refund) passes.
  const [shared] = await db.select({ id: shareGroup.id }).from(shareGroup).where(eq(shareGroup.bookingId, bookingId));
  if (shared && !opts.sharedUndo) throw new ApiError(409, 'shared_booking', 'This car is shared with other travellers, who paid their own parts. To leave, leave the group in Lobby; for anything else, ask Ride2Room support.');
  const out = await db.transaction(async (tx) => {
    // Decided under the booking's row lock, so a payment arriving now waits and then sees the cancel.
    const [b] = await tx
      .select()
      .from(booking)
      .where(and(eq(booking.id, bookingId), eq(booking.customerId, userId)))
      .for('update');
    if (!b) throw notFound('booking');
    if (b.status === 'cancelled') return { booking: b, refundMinor: 0 };
    if (!['held', 'paid'].includes(b.status)) throw new ApiError(409, 'cannot_cancel', `A ${b.status} booking cannot be cancelled.`);
    // The airport car of a hotel stay is paid with the stay, so it is cancelled with the stay (ADR 0015).
    const [stay] = await tx.select({ id: hotelBooking.id }).from(hotelBooking).where(eq(hotelBooking.rideBookingId, b.id));
    if (stay) throw new ApiError(409, 'cancel_with_stay', 'This car comes with your hotel booking. Cancel the hotel booking, or ask Ride2Room support.');
    const [rd] = await tx.select({ step: ride.step, leg: ride.leg }).from(ride).where(eq(ride.bookingId, b.id));
    if (rd && (rd.step === 'on_board' || rd.step === 'done')) throw new ApiError(409, 'ride_under_way', 'You are already in the car. For a problem, ask Ride2Room support.');
    // The first road of a return trip is done: the way back is changed or called off through support (ADR 0024).
    if (rd && rd.leg === 2) throw new ApiError(409, 'ride_under_way', 'The first ride is done. To change or call off the way back, ask Ride2Room support.');
    const [o] = await tx.select().from(offer).where(eq(offer.id, b.offerId));
    const free = now <= o!.freeCancelUntil;
    const refundMinor = b.status === 'paid' ? (free || opts.sharedUndo ? b.totalMinor : 0) : 0;
    const [nb] = await tx
      .update(booking)
      .set({ status: 'cancelled' })
      .where(and(eq(booking.id, b.id), eq(booking.status, b.status)))
      .returning();
    await record(tx, 'booking', b.id, 'booking.cancelled', actor(userId), { refundMinor, freeCancellation: free });
    if (b.status === 'paid') await tx.update(transferRequest).set({ status: 'cancelled' }).where(eq(transferRequest.id, b.requestId));
    const pays = await tx
      .select()
      .from(payment)
      .where(and(eq(payment.bookingId, b.id), inArray(payment.status, ['pending', 'succeeded'])))
      .for('update');
    for (const p of pays) {
      if (p.status === 'succeeded' && refundMinor > 0) {
        await tx.update(payment).set({ status: 'refunded' }).where(eq(payment.id, p.id));
        await record(tx, 'payment', p.id, 'payment.refunded', 'system', { amountMinor: refundMinor });
      } else if (p.status === 'pending') {
        // A payment still open on a cancelled hold: if the money comes anyway, settling sends it back.
        await tx.update(payment).set({ status: 'voided' }).where(eq(payment.id, p.id));
        await record(tx, 'payment', p.id, 'payment.voided', 'system', { amountMinor: p.amountMinor });
      }
    }
    return { booking: nb!, refundMinor };
  });
  await forgetPosition(db, [bookingId]); // a cancelled ride shares no position
  return out;
}
