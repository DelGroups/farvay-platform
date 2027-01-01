import { and, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { HOTELS } from '@/lib/hotels';
import { HOTEL_LEVELS, PLACES, TOWNS, townRoad } from '@/lib/towns';
import type { Db } from './db';
import { offer, priceOffer, priceRequest, transferRequest, trip } from './db/schema';
import { ApiError, notFound } from './errors';
import { record } from './events';
import { createPriceRequest, PriceRequestInput } from './hotels/service';
import { CONTACT } from './reviews';
import { newId, newRef } from './ids';
import { createRequest, LuggageInput, OPEN_REQUESTS_MAX, RequestInput } from './transfers/service';
import { cityIso } from '@/lib/destinations';

/*
 * "Get offers for all" on the trip planner (ADR 0026): one call asks for the whole trip. Every car ride becomes an
 * ordinary transfer request (drivers send offers), every day out by car a car by the hour, and every night in Baku a
 * price request to Baku's hotels. Hotels in other towns are not on Ride2Room yet: those stays are kept with the trip and
 * the traveller is told so, never that someone is answering. Nothing is booked or paid here.
 */

const TRIPS_PER_DAY = 5;
const town = z.enum(Object.keys(TOWNS) as [string, ...string[]]);
const place = z.enum(['gyd', ...Object.keys(TOWNS)] as [string, ...string[]]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A date like 2027-03-12');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'A time like 09:30');
/** The planner's own name for a part (ADR 0040): r0 a ride, d0.1 a driver for a day, t0.1 a day out, h0 a hotel. */
const partKey = z.string().regex(/^[rdth]\d{1,2}(\.\d{1,2})?$/, 'A part name like r0 or d1.2').optional();

export const TripInput = z
  .object({
    adults: z.number().int().min(1).max(7),
    children: z.number().int().min(0).max(6).default(0),
    /** Children's ages for the hotels; each child counts as 8 years old when not given. */
    childAges: z.array(z.number().int().min(0).max(17)).max(6).optional(),
    /** The car for every ride, and the bags by number and size (Del's luggage rule): needed when there is a ride. */
    car: z.enum(['sedan', 'suv', 'van']).default('sedan'),
    level: z.enum(['economy', 'comfort', 'premium']).default('economy'),
    luggage: LuggageInput.optional(),
    rides: z
      .array(z.object({ from: place, to: place, day, at: time.default('10:00'), k: partKey }).strict())
      .max(12)
      .default([]),
    /**
     * A car and driver by the hour in or from a town: a day out (8 hours), or a driver for one planned day inside a town,
     * for the hours that day takes (2, 4, 8 or 10).
     */
    dayTrips: z
      .array(
        z
          .object({
            town,
            day,
            what: z.string().trim().max(80).default(''),
            at: time.default('10:00'),
            hours: z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(10)]).default(8),
            /** A day out leaves the town (the default, as before); a driver for a day inside the town stays in it. */
            outsideCity: z.boolean().default(true),
            k: partKey,
          })
          .strict(),
      )
      .max(20)
      .default([]),
    /** Nights in a town: which kind of hotel and how many rooms. */
    /** The plan's own address on the planner page, so "My trips" opens this plan with its offers (ADR 0040). */
    addr: z
      .string()
      .regex(/^plan--[A-Za-z0-9._~-]{1,800}$/)
      .optional(),
    stays: z
      .array(z.object({ town, checkIn: day, checkOut: day, level: z.enum(['low', 'mid', 'top']).default('mid'), rooms: z.number().int().min(1).max(4).default(1), k: partKey }).strict())
      .max(10)
      .default([]),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.adults + v.children > 7) ctx.addIssue({ code: 'custom', path: ['children'], message: 'Up to 7 people in one plan.' });
    if (v.childAges && v.childAges.length !== v.children) ctx.addIssue({ code: 'custom', path: ['childAges'], message: 'One age for each child.' });
    if (!v.rides.length && !v.dayTrips.length && !v.stays.length) ctx.addIssue({ code: 'custom', path: ['rides'], message: 'Nothing to ask for: add a ride, a day out or a night.' });
    if ((v.rides.length || v.dayTrips.length) && !v.luggage)
      ctx.addIssue({ code: 'custom', path: ['luggage'], message: 'Say how many bags you have and how big they are, or that you have none.' });
    v.rides.forEach((r, i) => {
      if (r.from === r.to) ctx.addIssue({ code: 'custom', path: ['rides', i, 'to'], message: 'The ride goes to another place.' });
      else if (!townRoad(r.from, r.to)) ctx.addIssue({ code: 'custom', path: ['rides', i, 'to'], message: 'There is no road for this ride in the planner.' });
    });
  });
export type TripInput = z.infer<typeof TripInput>;

const pickupIn = (d: string, t: string) => cityIso(null, d, t);
const HOTEL_STARS = { low: HOTEL_LEVELS.low.stars, mid: HOTEL_LEVELS.mid.stars, top: HOTEL_LEVELS.top.stars } as const;

export async function createTrip(db: Db, userId: string, input: TripInput, now = new Date()) {
  const people = input.adults + input.children;
  const childAges = input.childAges ?? Array.from({ length: input.children }, () => 8);
  const first = [...input.rides.map((r) => r.day), ...input.dayTrips.map((r) => r.day), ...input.stays.map((s) => s.checkIn)].sort()[0]!;

  // Every part is checked before anything is sent, so a plan is asked for whole or not at all.
  const rides = input.rides.map((r) =>
    RequestInput.parse({
      from: PLACES[r.from],
      to: PLACES[r.to],
      pickupAt: pickupIn(r.day, r.at),
      car: input.car,
      level: input.level,
      people,
      luggage: input.luggage,
      note: 'Part of a trip from the Ride2Room trip planner.',
    }),
  );
  const days = input.dayTrips.map((d) =>
    RequestInput.parse({
      kind: 'hourly',
      from: PLACES[d.town],
      hours: d.hours,
      outsideCity: d.outsideCity,
      pickupAt: pickupIn(d.day, d.at),
      car: input.car,
      level: input.level,
      people,
      luggage: input.luggage,
      // Companies read the note: contact details in it are taken out, as in reviews (ADR 0018).
      note: `A day out from the Ride2Room trip planner${d.what ? `: ${d.what.replace(new RegExp(CONTACT.source, 'gi'), '[removed]')}` : ''}.`,
    }),
  );
  const stays = input.stays.map((s) => {
    if (s.town !== 'baku') return { ...s, asked: false as const, ask: null };
    const stars: readonly number[] = HOTEL_STARS[s.level];
    const hotelIds = HOTELS.filter((h) => stars.includes(h.stars)).map((h) => h.id);
    if (!hotelIds.length) return { ...s, asked: false as const, ask: null };
    const ask = PriceRequestInput.parse({ stay: { checkIn: s.checkIn, checkOut: s.checkOut, adults: input.adults, childAges, rooms: s.rooms }, hotelIds });
    return { ...s, asked: true as const, ask };
  });

  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    // One trip at a time per traveller, so parallel sends cannot pass the daily limit together.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'trip:' + userId}))`);
    const [made] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(trip)
      .where(and(eq(trip.customerId, userId), gte(trip.createdAt, new Date(now.getTime() - 864e5))));
    if ((made?.n ?? 0) >= TRIPS_PER_DAY) throw new ApiError(429, 'too_many_trips', 'You sent several trips today. Offers for them are on the way; change one of them instead.');
    // The shared cap on requests waiting for offers: say before sending how many this trip can still ask for.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'requests:' + userId}))`);
    const [open] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(transferRequest)
      .where(and(eq(transferRequest.customerId, userId), eq(transferRequest.status, 'open'), gt(transferRequest.pickupAt, now)));
    const wanted = rides.length + days.length;
    if ((open?.n ?? 0) + wanted > OPEN_REQUESTS_MAX)
      throw new ApiError(
        429,
        'too_many_requests',
        `This trip asks drivers for ${wanted} rides and days, and you can have ${OPEN_REQUESTS_MAX} requests waiting for offers at once (${open?.n ?? 0} now). Go on your own on some days, or cancel some requests first.`,
      );
    const id = newId();
    const rideIds: string[] = [];
    for (const r of [...rides, ...days]) rideIds.push((await createRequest(t, userId, r, now)).id);
    const stayIds: (string | null)[] = [];
    for (const s of stays) stayIds.push(s.asked ? (await createPriceRequest(t, userId, s.ask, now)).id : null);
    const plan: TripPlan = {
      rides: input.rides,
      dayTrips: input.dayTrips,
      stays: stays.map(({ town: tw, checkIn, checkOut, level, rooms, k }, i) => ({ town: tw, checkIn, checkOut, level, rooms, priceRequestId: stayIds[i]!, k: k ?? null })),
      // The planner's part names, so offers land on the right row of the plan (ADR 0040).
      addr: input.addr ?? null,
      keys: Object.fromEntries([...input.rides, ...input.dayTrips].map((x, i) => [rideIds[i]!, x.k ?? null]).filter(([, k]) => k)),
      car: input.car,
      level: input.level,
      luggage: input.luggage ?? null,
    };
    await tx.insert(trip).values({ id, ref: newRef('TR'), customerId: userId, firstDay: first, adults: input.adults, children: input.children, plan });
    if (rideIds.length) await tx.update(transferRequest).set({ tripId: id }).where(inArray(transferRequest.id, rideIds));
    const asked = stayIds.filter((x): x is string => !!x);
    if (asked.length) await tx.update(priceRequest).set({ tripId: id }).where(inArray(priceRequest.id, asked));
    await record(tx, 'trip', id, 'trip.sent', `user:${userId}`, { rides: rides.length, dayTrips: days.length, stays: stays.length, hotelsAsked: asked.length });
    return getTrip(t, userId, id, now);
  });
}

export type TripPlan = {
  rides: TripInput['rides'];
  dayTrips: TripInput['dayTrips'];
  stays: { town: string; checkIn: string; checkOut: string; level: string; rooms: number; priceRequestId: string | null; k?: string | null }[];
  keys?: Record<string, string>;
  addr?: string | null;
  car: string;
  level: string;
  luggage: unknown;
};

/** The traveller's own trip and how far each part has got. Another person's trip is a 404. */
export async function getTrip(db: Db, userId: string, id: string, now = new Date()) {
  const [t] = await db
    .select()
    .from(trip)
    .where(and(eq(trip.id, id), eq(trip.customerId, userId)));
  if (!t) throw notFound('trip');
  const plan = t.plan as TripPlan;
  const reqs = await db.select().from(transferRequest).where(eq(transferRequest.tripId, t.id));
  const offers = reqs.length
    ? await db
        .select({ r: offer.requestId, n: sql<number>`count(*)::int` })
        .from(offer)
        .where(and(inArray(offer.requestId, reqs.map((r) => r.id)), eq(offer.status, 'active'), lte(offer.visibleAt, now)))
        .groupBy(offer.requestId)
    : [];
  const count = new Map(offers.map((o) => [o.r, o.n]));
  const prs = await db.select().from(priceRequest).where(eq(priceRequest.tripId, t.id));
  const answers = prs.length
    ? await db
        .select({ r: priceOffer.requestId, n: sql<number>`count(*)::int` })
        .from(priceOffer)
        .where(and(inArray(priceOffer.requestId, prs.map((r) => r.id)), lte(priceOffer.answerAt, now), sql`${priceOffer.totalMinor} is not null`))
        .groupBy(priceOffer.requestId)
    : [];
  const answered = new Map(answers.map((a) => [a.r, a.n]));
  return {
    id: t.id,
    ref: t.ref,
    firstDay: t.firstDay,
    adults: t.adults,
    children: t.children,
    createdAt: t.createdAt.toISOString(),
    /** The plan on the planner page, with every part's offers to choose (ADR 0040). */
    links: { plan: `/plan?trip=${t.id}${plan.addr ? `#${plan.addr}` : ''}`, offers: `/api/v1/trips/${t.id}/offers` },
    rides: reqs
      .sort((a, b) => a.pickupAt.getTime() - b.pickupAt.getTime())
      .map((r) => ({
        requestId: r.id,
        ref: r.ref,
        kind: r.kind,
        from: r.fromPlace,
        to: r.toPlace,
        pickupAt: r.pickupAt.toISOString(),
        status: r.status,
        offers: count.get(r.id) ?? 0,
        links: { offers: `/api/v1/transfers/requests/${r.id}/offers` },
      })),
    stays: plan.stays.map((s) => {
      const pr = s.priceRequestId ? prs.find((x) => x.id === s.priceRequestId) : undefined;
      return {
        town: TOWNS[s.town as keyof typeof TOWNS]?.name ?? s.town,
        checkIn: s.checkIn,
        checkOut: s.checkOut,
        level: s.level,
        rooms: s.rooms,
        status: pr ? 'asked' : 'no_hotels_yet',
        ...(pr ? { priceRequestId: pr.id, answers: answered.get(pr.id) ?? 0, links: { answers: `/api/v1/hotels/price-requests/${pr.id}` } } : {}),
        ...(pr ? {} : { note: `No hotels in ${TOWNS[s.town as keyof typeof TOWNS]?.name ?? s.town} are on Ride2Room yet. Your stay is kept with the trip.` }),
      };
    }),
  };
}

/** The traveller's trips, newest first (for their account and their agent). */
export async function myTrips(db: Db, userId: string) {
  const rows = await db.select({ id: trip.id }).from(trip).where(eq(trip.customerId, userId));
  const out = [];
  for (const r of rows) out.push(await getTrip(db, userId, r.id));
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
