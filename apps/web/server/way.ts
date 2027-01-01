import { and, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { hotelById, lastFreeDay, roomsOf } from '@/lib/hotels';
import { townRoadByName } from '@/lib/towns';
import { findRoad } from '@/lib/transfers';
import type { Db } from './db';
import { booking, hotelBooking, hotelPayment, offer, payment, priceOffer, priceRequest, provider, transferRequest, trip, wayOffer } from './db/schema';
import { ApiError, notFound } from './errors';
import { record } from './events';
import { createBooking } from './hotels/service';
import { newId } from './ids';
import { startPayment } from './payments';
import { insertOffer, LEVEL_YEAR, openRequests, type Partner } from './partner/service';
import { publicRatings } from './reviews';
import { getSetting } from './settings';
import { holdOffer } from './transfers/service';
import type { TripPlan } from './trips';

/*
 * Offers on the trip plan itself, and one company's price for the whole way (ADR 0040).
 *
 * Every car part of a trip is an ordinary transfer request with ordinary offers. A company's price for the whole way is a
 * `way_offer` plus one `offer` per part at its whole-manat share (offer.way_offer_id), so holding, paying, the ride day and
 * cancelling stay exactly as for one ride: cancelling one ride gives back only that ride's share. The parts of a way are
 * taken together or not at all. Several parts are paid on one page: each booking keeps its own payment row, tied by
 * group_id. Prices on a trip hold for `trip.price_hold_hours` (2 days).
 */

const az = (minor: number) => Math.round(minor) / 100;
const LIVE_BOOKING = ['paid', 'completed'] as const;

/** Our car pictures on the planner page, by model; anything else shows a plain car sign there. */
function carPicture(model: string) {
  const m = model.toLowerCase();
  for (const [re, pic] of [
    [/corolla/, 'corolla'],
    [/civic/, 'civic'],
    [/camry/, 'camry'],
    [/bmw/, 'bmw'],
    [/sorento/, 'sorento'],
    [/range/, 'range'],
    [/vito|v-class/, 'vito'],
  ] as const)
    if (re.test(m)) return pic;
  return '';
}

async function ownTrip(db: Db, userId: string, tripId: string) {
  const [t] = await db
    .select()
    .from(trip)
    .where(and(eq(trip.id, tripId), eq(trip.customerId, userId)));
  if (!t) throw notFound('trip');
  return t;
}

async function ratings(db: Db, providers: (typeof provider.$inferSelect)[]) {
  const real = await publicRatings(
    db,
    providers.filter((p) => !p.sample).map((p) => p.id),
  );
  return (p: typeof provider.$inferSelect) =>
    p.sample ? { rate: p.rating ? p.rating / 10 : null, n: p.reviews } : { rate: real.get(p.id)?.rating ?? null, n: real.get(p.id)?.reviews ?? 0 };
}

/** The traveller's trip with every part's offers, in the shape the planner page reads (window.PLAN_OFFERS). */
export async function tripOffers(db: Db, userId: string, tripId: string, now = new Date()) {
  const t = await ownTrip(db, userId, tripId);
  const plan = t.plan as TripPlan;
  const keys = plan.keys ?? {};
  const reqs = await db.select().from(transferRequest).where(eq(transferRequest.tripId, t.id));
  const keyOf = (requestId: string) => keys[requestId];
  const rows = reqs.length
    ? await db
        .select({ o: offer, p: provider })
        .from(offer)
        .innerJoin(provider, eq(provider.id, offer.providerId))
        .where(and(inArray(offer.requestId, reqs.map((r) => r.id)), sql`${offer.visibleAt} <= ${now}`))
    : [];
  const mine = reqs.length
    ? await db
        .select()
        .from(booking)
        .where(and(eq(booking.customerId, userId), inArray(booking.requestId, reqs.map((r) => r.id)), inArray(booking.status, [...LIVE_BOOKING])))
    : [];
  const ways = await db
    .select({ w: wayOffer, p: provider })
    .from(wayOffer)
    .innerJoin(provider, eq(provider.id, wayOffer.providerId))
    .where(eq(wayOffer.tripId, t.id));
  const rate = await ratings(db, [...rows.map((r) => r.p), ...ways.map((w) => w.p)]);

  const parts: Record<string, unknown[]> = {};
  const none: Record<string, boolean> = {};
  const done: Record<string, string> = {};
  const ended: Record<string, boolean> = {};
  let wdone = '';
  const bookedOffer = new Map(mine.map((b) => [b.offerId, b]));
  const carOf = (o: typeof offer.$inferSelect, p: typeof provider.$inferSelect) => ({
    id: o.id,
    co: p.name,
    ...rate(p),
    car: [o.carModel, carPicture(o.carModel), o.carYear],
    az: az(o.totalMinor),
    end: o.expiresAt.toISOString(),
  });
  for (const r of reqs) {
    const k = keyOf(r.id);
    if (!k) continue;
    const list = rows.filter(({ o }) => o.requestId === r.id);
    const booked = list.find(({ o }) => bookedOffer.has(o.id));
    if (booked) {
      done[k] = booked.o.id;
      if (booked.o.wayOfferId) wdone = booked.o.wayOfferId;
      // A booked part keeps naming its company on the plan.
      if (!booked.o.wayOfferId) parts[k] = [carOf(booked.o, booked.p)];
      continue;
    }
    if (r.status !== 'open') continue;
    const open = list.filter(({ o }) => !o.wayOfferId && o.status === 'active' && o.expiresAt > now);
    if (open.length) parts[k] = open.sort((a, b) => a.o.totalMinor - b.o.totalMinor).map(({ o, p }) => carOf(o, p));
  }

  // One company for the whole way: shown while every part it covers is still open (or booked through it).
  const way = [];
  for (const { w, p } of ways) {
    const ids = Object.keys(w.shares);
    const sh: Record<string, number> = {};
    let ok = ids.every((id) => !!keyOf(id));
    for (const id of ids) if (keyOf(id)) sh[keyOf(id)!] = az(w.shares[id]!);
    const isDone = wdone === w.id;
    if (!isDone) {
      ok &&= w.status === 'active' && w.expiresAt > now;
      ok &&= ids.every((id) => reqs.find((r) => r.id === id)?.status === 'open');
    }
    if (!ok) continue;
    way.push({ id: w.id, co: p.name, ...rate(p), car: [w.carModel, carPicture(w.carModel), w.carYear], az: az(w.totalMinor), end: w.expiresAt.toISOString(), sh });
  }

  // Hotels: the answers to each stay's price request; towns without hotels on Ride2Room say so.
  for (const s of plan.stays) {
    if (!s.k) continue;
    if (!s.priceRequestId) {
      none[s.k] = true;
      continue;
    }
    const answers = await db
      .select()
      .from(priceOffer)
      .where(and(eq(priceOffer.requestId, s.priceRequestId), sql`${priceOffer.answerAt} <= ${now}`));
    const taken = answers.length
      ? await db
          .select({ id: hotelBooking.priceOfferId })
          .from(hotelBooking)
          .where(
            and(
              eq(hotelBooking.customerId, userId),
              inArray(hotelBooking.priceOfferId, answers.map((a) => a.id)),
              inArray(hotelBooking.status, ['waiting_hotel', 'confirmed']),
            ),
          )
      : [];
    const hotel = (o: typeof priceOffer.$inferSelect) => {
      const h = hotelById(o.hotelId);
      const room = h && roomsOf(h).find((r) => r.id === o.roomId);
      return {
        id: o.id,
        hotelId: o.hotelId,
        co: h?.name ?? o.hotelId,
        rate: h ? h.score : null,
        n: h?.reviews ?? 0,
        az: az(o.totalMinor ?? o.wasMinor),
        food: o.rate === 'flex' || h?.stars === 5,
        desk: false,
        room: room?.name ?? o.roomId,
        free: o.rate === 'flex' ? (lastFreeDay(s.checkIn, now) ?? false) : false,
        end: o.expiresAt.toISOString(),
      };
    };
    const got = taken[0]?.id ? answers.find((a) => a.id === taken[0]!.id) : undefined;
    if (got) {
      done[s.k] = got.id;
      parts[s.k] = [hotel(got)];
      continue;
    }
    const open = answers.filter((a) => a.totalMinor !== null && a.status === 'open' && a.expiresAt > now);
    if (open.length) parts[s.k] = open.sort((a, b) => a.totalMinor! - b.totalMinor!).map(hotel);
  }
  const open = reqs.some((r) => r.status === 'open') || plan.stays.some((s) => s.k && s.priceRequestId && !done[s.k]);
  return { tripId: t.id, ref: t.ref, parts, none, way, done, ended, wdone, st: open ? 'sent' : 'booked' };
}

export const BookTripInput = z
  .object({
    /** Each chosen part: the planner's part name and the offer (a car offer, or a hotel's price answer). */
    parts: z
      .array(z.object({ k: z.string().regex(/^[rdth]\d{1,2}(\.\d{1,2})?$/), id: z.string().min(1).max(60) }).strict())
      .max(40)
      .default([]),
    /** One company for the whole way: every car part it covers is taken together. */
    way: z.string().min(1).max(60).nullable().default(null),
    passengerName: z.string().trim().min(2).max(80),
    passengerPhone: z
      .string()
      .trim()
      .regex(/^\+[0-9 ]{7,18}$/, 'Phone with country code, e.g. +44 7700 900123'),
  })
  .strict()
  .refine((v) => v.parts.length || v.way, { message: 'Choose at least one part.', path: ['parts'] });

/**
 * Holds every chosen part and opens one payment page for them all. Nothing is taken until the traveller pays there;
 * a part that cannot be held stops the whole call, so the traveller never pays for half of what they chose by mistake.
 * Paying only some parts first is fine: the rest stay open with their offers.
 */
export async function bookTrip(db: Db, userId: string, tripId: string, input: z.infer<typeof BookTripInput>, idem: string, now = new Date()) {
  const t = await ownTrip(db, userId, tripId);
  const plan = t.plan as TripPlan;
  const keys = plan.keys ?? {};
  const reqs = await db.select().from(transferRequest).where(eq(transferRequest.tripId, t.id));
  const byKey = new Map(reqs.filter((r) => keys[r.id]).map((r) => [keys[r.id]!, r]));
  const group = newId();

  return db.transaction(async (tx) => {
    const d = tx as unknown as Db;
    const carOffers: string[] = [];
    const wayParts = new Set<string>();
    if (input.way) {
      const [w] = await d
        .select()
        .from(wayOffer)
        .where(and(eq(wayOffer.id, input.way), eq(wayOffer.tripId, t.id)))
        .for('update');
      if (!w) throw notFound('way_offer');
      if (w.status !== 'active' || w.expiresAt <= now) throw new ApiError(409, 'offer_expired', 'This price for the whole way has ended. Choose again.');
      const own = await d
        .select()
        .from(offer)
        .where(and(eq(offer.wayOfferId, w.id), inArray(offer.requestId, Object.keys(w.shares))));
      if (own.length !== Object.keys(w.shares).length) throw new ApiError(409, 'offer_taken', 'Part of this whole-way price is no longer free.');
      for (const o of own) {
        wayParts.add(o.requestId);
        if (o.status === 'taken') {
          // Paid earlier in this way by this traveller (a part of the group that went through): keep it, pay the rest.
          const [mine] = await d
            .select({ id: booking.id })
            .from(booking)
            .where(and(eq(booking.offerId, o.id), eq(booking.customerId, userId), eq(booking.status, 'paid')));
          if (!mine) throw new ApiError(409, 'offer_taken', 'Part of this whole-way price is no longer free.');
          continue;
        }
        carOffers.push(o.id);
      }
      if (!carOffers.length) throw new ApiError(409, 'already_paid', 'Every part of this whole-way price is paid.');
    }
    for (const part of input.parts) {
      if (part.k.startsWith('h')) continue;
      const r = byKey.get(part.k);
      if (!r) throw notFound('part');
      if (wayParts.has(r.id)) continue; // covered by the whole way
      const [o] = await d
        .select()
        .from(offer)
        .where(and(eq(offer.id, part.id), eq(offer.requestId, r.id), isNull(offer.wayOfferId)));
      if (!o) throw notFound('offer');
      carOffers.push(o.id);
    }

    const bookings: { kind: 'car' | 'hotel'; k: string | null; id: string; ref: string; total: number; minor: number }[] = [];
    for (const oid of carOffers) {
      const b = await holdOffer(d, userId, oid, { passengerName: input.passengerName, passengerPhone: input.passengerPhone }, now, { wayPart: wayParts.size > 0 });
      const p = await startPayment(d, userId, b.id, `${idem}:${b.id}`, now);
      await d.update(payment).set({ groupId: group }).where(eq(payment.id, p.id));
      bookings.push({ kind: 'car', k: keys[b.requestId] ?? null, id: b.id, ref: b.ref, total: az(b.totalMinor), minor: b.totalMinor });
    }
    for (const part of input.parts.filter((x) => x.k.startsWith('h'))) {
      const stay = plan.stays.find((s) => s.k === part.k);
      if (!stay?.priceRequestId) throw notFound('part');
      const [row] = await d
        .select({ o: priceOffer, r: priceRequest })
        .from(priceOffer)
        .innerJoin(priceRequest, eq(priceRequest.id, priceOffer.requestId))
        .where(and(eq(priceOffer.id, part.id), eq(priceOffer.requestId, stay.priceRequestId), eq(priceRequest.customerId, userId)));
      if (!row) throw notFound('price_offer');
      const { o, r } = row;
      const made = await createBooking(
        d,
        userId,
        {
          hotelId: o.hotelId,
          room: o.roomId,
          rate: o.rate === 'flex' ? 'flex' : 'low',
          stay: { checkIn: r.checkIn, checkOut: r.checkOut, adults: r.adults, childAges: r.childAges, rooms: r.rooms },
          payAtHotel: false,
          priceOfferId: o.id,
          guestName: input.passengerName,
          guestPhone: input.passengerPhone,
        },
        `${idem}:${o.id}`,
        now,
      );
      await d.update(hotelPayment).set({ groupId: group }).where(eq(hotelPayment.id, made.payment.id));
      bookings.push({ kind: 'hotel', k: part.k, id: made.booking.id, ref: made.booking.ref, total: az(made.booking.totalMinor), minor: made.booking.totalMinor });
    }
    await record(tx, 'trip', t.id, 'trip.parts_held', `user:${userId}`, { group, parts: bookings.map((b) => b.k), way: input.way });
    return {
      group,
      bookings: bookings.map((b) => ({ kind: b.kind, k: b.k, id: b.id, ref: b.ref, total: b.total })),
      total: az(bookings.reduce((s, b) => s + b.minor, 0)),
      currency: 'AZN',
      continueUrl: `/pay/sandbox/group/${group}`,
    };
  });
}

/** The payments of one group, only if every one of them is this traveller's. */
export async function groupForCheckout(db: Db, userId: string, group: string) {
  const cars = await db
    .select({ p: payment, b: booking })
    .from(payment)
    .innerJoin(booking, eq(booking.id, payment.bookingId))
    .where(eq(payment.groupId, group));
  const hotels = await db
    .select({ p: hotelPayment, b: hotelBooking })
    .from(hotelPayment)
    .innerJoin(hotelBooking, eq(hotelBooking.id, hotelPayment.bookingId))
    .where(eq(hotelPayment.groupId, group));
  if (!cars.length && !hotels.length) return null;
  if (cars.some((c) => c.b.customerId !== userId) || hotels.some((h) => h.b.customerId !== userId)) return null;
  return { cars, hotels };
}

/* ---------------- The company's side ---------------- */

function mayOffer(p: Partner) {
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'Whole trips are for transfer companies.');
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'role_cannot_offer', 'Only the owner or office staff can send prices.');
}

/**
 * Trips whose car parts the company can price as one way: two or more open parts it can see (its work area and the
 * demo rule of openRequests apply), each with the price its own rules put on it.
 */
export async function wayRequests(db: Db, p: Partner, now = new Date()) {
  mayOffer(p);
  const list = await openRequests(db, p, now);
  if (!list.length) return [];
  const rows = await db
    .select({ id: transferRequest.id, tripId: transferRequest.tripId })
    .from(transferRequest)
    .where(inArray(transferRequest.id, list.map((r) => r.id)));
  const tripOf = new Map(rows.map((r) => [r.id, r.tripId]));
  const byTrip = new Map<string, typeof list>();
  for (const r of list) {
    const t = tripOf.get(r.id);
    if (!t) continue;
    byTrip.set(t, [...(byTrip.get(t) ?? []), r]);
  }
  const ids = [...byTrip.entries()].filter(([, l]) => l.length >= 2).map(([t]) => t);
  if (!ids.length) return [];
  const trips = await db.select().from(trip).where(inArray(trip.id, ids));
  const mine = await db
    .select()
    .from(wayOffer)
    .where(and(eq(wayOffer.providerId, p.company.id), inArray(wayOffer.tripId, ids)));
  const less = await getSetting<number>(db, 'trip.way_less_percent');
  return trips.map((t) => {
    const parts = byTrip.get(t.id)!.sort((a, b) => a.pickupAt.localeCompare(b.pickupAt));
    const plan = t.plan as TripPlan;
    const w = mine.find((x) => x.status === 'active' && x.expiresAt > now);
    return {
      tripId: t.id,
      ref: t.ref,
      people: t.adults + t.children,
      firstDay: t.firstDay,
      nights: plan.stays.map((s) => ({ town: s.town, checkIn: s.checkIn, checkOut: s.checkOut })),
      parts: parts.map((r) => {
        const road = findRoad(r.from, r.to) ?? townRoadByName(r.from, r.to);
        return { ...r, myOffer: null, km: road?.km ?? null, minutes: road?.minutes ?? null };
      }),
      offersCloseAt: parts.map((r) => r.offersCloseAt).sort()[0],
      wayLessPercent: less,
      myWayOffer: w ? { id: w.id, total: az(w.totalMinor), shares: Object.fromEntries(Object.entries(w.shares).map(([k, v]) => [k, az(v)])), sep: w.sep, status: w.status } : null,
    };
  });
}

export const WayOfferInput = z
  .object({
    total: z.number().int().positive().max(100000),
    /** Whole manats per part (request id -> price). Left out: the total is split by each part's distance-free share. */
    shares: z.record(z.string(), z.number().int().positive()).optional(),
    carModel: z.string().trim().min(2).max(60),
    carYear: z.number().int().min(2000).max(2100),
    note: z.string().trim().max(300).default(''),
    /** Also offer each part on its own, at these prices (request id -> price). */
    single: z.record(z.string(), z.number().int().positive().max(100000)).optional(),
    /** The driver saw every bag by size on every part and it fits (Del's luggage rule). */
    luggageChecked: z.literal(true),
  })
  .strict();

/** Splits a whole-manat total by weights, so the parts add up to the total exactly (largest remainders). */
export function splitWhole(total: number, weights: number[]) {
  const w = weights.some((x) => x > 0) ? weights.map((x) => Math.max(0, x)) : weights.map(() => 1);
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (total * x) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}

export async function sendWayOffer(db: Db, p: Partner, tripId: string, input: z.infer<typeof WayOfferInput>, now = new Date()) {
  mayOffer(p);
  const visible = (await wayRequests(db, p, now)).find((x) => x.tripId === tripId);
  if (!visible) throw notFound('trip');
  const parts = visible.parts;
  const ids = parts.map((r) => r.id);
  for (const r of parts)
    if (input.carYear < (LEVEL_YEAR[r.level] ?? 2018)) throw new ApiError(422, 'car_too_old', `A ${r.level} ride needs a car from ${LEVEL_YEAR[r.level]} or newer.`);
  if (input.total < ids.length) throw new ApiError(422, 'share_too_small', 'Every part needs at least 1 AZN.');
  let shares: number[];
  if (input.shares) {
    if (Object.keys(input.shares).length !== ids.length || !ids.every((id) => input.shares![id]))
      throw new ApiError(422, 'shares_not_matching', 'Give a share for every part of the trip, and only for those.');
    shares = ids.map((id) => input.shares![id]!);
    if (shares.reduce((a, b) => a + b, 0) !== input.total) throw new ApiError(422, 'shares_not_adding_up', 'The parts must add up to the whole price.');
  } else shares = splitWhole(input.total, parts.map((r) => r.fromRules?.total ?? 0));
  if (shares.some((x) => x < 1)) throw new ApiError(422, 'share_too_small', 'Every part needs at least 1 AZN. Give the parts their own prices.');
  if (input.single && !Object.keys(input.single).every((id) => ids.includes(id))) throw new ApiError(422, 'shares_not_matching', 'Single prices are only for this trip’s parts.');
  const holdHours = await getSetting<number>(db, 'trip.price_hold_hours');
  const firstClose = Math.min(...parts.map((r) => Date.parse(r.offersCloseAt)));
  const expiresAt = new Date(Math.min(now.getTime() + holdHours * 3600e3, firstClose + 24 * 3600e3));

  return db.transaction(async (tx) => {
    const d = tx as unknown as Db;
    // One live whole-way price per company and trip: a new one replaces the old.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'way:' + tripId + ':' + p.company.id}))`);
    const old = await d
      .select()
      .from(wayOffer)
      .where(and(eq(wayOffer.tripId, tripId), eq(wayOffer.providerId, p.company.id), eq(wayOffer.status, 'active')))
      .for('update');
    for (const w of old) if (await wayInUse(d, w.id, now)) throw new ApiError(409, 'offer_taken', 'The traveller is taking your current price now. It can’t be changed.');
    for (const w of old) await withdrawWay(d, w.id, `user:${p.userId}`);
    const id = newId();
    const shareMap = Object.fromEntries(ids.map((rid, i) => [rid, shares[i]! * 100]));
    await d.insert(wayOffer).values({
      id,
      tripId,
      providerId: p.company.id,
      totalMinor: input.total * 100,
      currency: 'AZN',
      shares: shareMap,
      carModel: input.carModel,
      carYear: input.carYear,
      note: input.note,
      sep: !!input.single,
      expiresAt,
      status: 'active',
    });
    await record(tx, 'way_offer', id, 'way_offer.sent', `user:${p.userId}`, { tripId, providerId: p.company.id, totalMinor: input.total * 100, shares: shareMap });
    const full = await d.select().from(transferRequest).where(inArray(transferRequest.id, ids));
    for (const r of full) {
      const o = await insertOffer(d, r, p.company.id, { total: shareMap[r.id]! / 100, carModel: input.carModel, carYear: input.carYear, payOnSite: false }, `user:${p.userId}`, now, {
        wayOfferId: id,
        luggageChecked: r.luggage,
      });
      await d.update(offer).set({ wayOfferId: id, expiresAt }).where(eq(offer.id, o.id));
    }
    // "Offer each part on its own too": ordinary offers at the company's own prices (a part it already priced keeps that price).
    if (input.single)
      for (const r of full) {
        const price = input.single[r.id];
        if (!price) continue;
        const [had] = await d
          .select({ id: offer.id })
          .from(offer)
          .where(and(eq(offer.requestId, r.id), eq(offer.providerId, p.company.id), isNull(offer.wayOfferId), inArray(offer.status, ['active', 'held', 'taken'])));
        if (had) continue;
        await insertOffer(d, r, p.company.id, { total: price, carModel: input.carModel, carYear: input.carYear, payOnSite: false }, `user:${p.userId}`, now, {
          luggageChecked: r.luggage,
          alongsideWay: id,
        });
      }
    return { id, total: input.total, shares: Object.fromEntries(ids.map((rid, i) => [rid, shares[i]!])), expiresAt: expiresAt.toISOString(), status: 'active' };
  });
}

/** A part of the way is held by a traveller who is paying now, or already paid. Call it with the way row locked. */
async function wayInUse(db: Db, id: string, now: Date) {
  const [held] = await db
    .select({ id: booking.id })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .where(and(eq(offer.wayOfferId, id), or(eq(booking.status, 'paid'), and(eq(booking.status, 'held'), gt(booking.holdUntil, now)))))
    .limit(1);
  return !!held;
}

async function withdrawWay(db: Db, id: string, by: string) {
  await db.update(wayOffer).set({ status: 'withdrawn' }).where(and(eq(wayOffer.id, id), eq(wayOffer.status, 'active')));
  await record(db, 'way_offer', id, 'way_offer.withdrawn', by, {});
  const parts = await db
    .select()
    .from(offer)
    .where(and(eq(offer.wayOfferId, id), eq(offer.status, 'active')));
  for (const o of parts) {
    await db.update(offer).set({ status: 'withdrawn' }).where(eq(offer.id, o.id));
    await record(db, 'offer', o.id, 'offer.withdrawn', by, { wayOfferId: id });
  }
}

export async function withdrawWayOffer(db: Db, p: Partner, id: string, now = new Date()) {
  mayOffer(p);
  return db.transaction(async (tx) => {
    const d = tx as unknown as Db;
    // The same row lock bookTrip takes, so a traveller can't start paying between the check and the withdraw.
    const [w] = await d
      .select()
      .from(wayOffer)
      .where(and(eq(wayOffer.id, id), eq(wayOffer.providerId, p.company.id)))
      .for('update');
    if (!w) throw notFound('way_offer');
    if (w.status !== 'active') throw new ApiError(409, 'offer_not_active', 'This whole-way price is no longer open.');
    // Once the traveller holds a part (they are paying now), the price stays until the hold ends.
    if (await wayInUse(d, id, now)) throw new ApiError(409, 'offer_taken', 'The traveller is taking this price now.');
    await withdrawWay(d, id, `user:${p.userId}`);
    return { id, status: 'withdrawn' };
  });
}

/** When a way's part is paid, the way is taken; its other parts were paid in the same group. */
export async function markWayTaken(db: Db, offerId: string) {
  const [o] = await db.select().from(offer).where(eq(offer.id, offerId));
  if (!o?.wayOfferId) return;
  // Taken only once every part is paid; until then the rest can still be paid while the price holds.
  const [left] = await db
    .select({ id: offer.id })
    .from(offer)
    .where(and(eq(offer.wayOfferId, o.wayOfferId), ne(offer.status, 'taken')))
    .limit(1);
  if (left) {
    await record(db, 'way_offer', o.wayOfferId, 'way_offer.part_paid', 'system', { bookingOfferId: offerId });
    return;
  }
  const [w] = await db.update(wayOffer).set({ status: 'taken' }).where(and(eq(wayOffer.id, o.wayOfferId), eq(wayOffer.status, 'active'))).returning();
  if (w) await record(db, 'way_offer', w.id, 'way_offer.taken', 'system', { bookingOfferId: offerId });
}

