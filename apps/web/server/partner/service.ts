import { currencyOf, servesCity } from '@/lib/destinations';
import { and, asc, desc, eq, gt, inArray, isNull, like, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { findRoad, price, type CapacityTable, type CarType, type Level } from '@/lib/transfers';
import { areaOf, loadRules, priceFromRules, readyCars } from './rules';
import { plainTrip, tripName } from '@/lib/trip';
import { sandboxCodes } from '../auth';
import type { Db } from '../db';
import { booking, event, offer, partnerApplication, partnerCar, partnerMember, provider, setting, transferRequest, user } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { ridesOf } from './ride';
import { inArea, loadArea } from './prefs';
import { DEMO_COMPANY, demoOn, ensureDemo, isDemoCustomer } from '../demo';
import { newId } from '../ids';
import { getSetting } from '../settings';
import { sendNotice } from '../email';
import { quietly, travellerEmail } from '../tours';
import { SITE_URL } from '@/lib/site';
import { NOW_FREE_CANCEL_MS } from '@/lib/ride-now';

/**
 * The partner panel's server side: a company sees open requests it can serve, sends offers, and sees the bookings it won.
 * Every call is checked here, on the server, against the company of the signed-in person (CLAUDE.md access rule).
 */

export type Partner = {
  userId: string;
  email: string;
  role: 'owner' | 'staff' | 'driver';
  company: typeof provider.$inferSelect;
  /** The team row this sign-in came through (a driver's own sign-in is linked to one partner_driver by it). */
  memberId?: string;
};

const notPartner = () =>
  new ApiError(403, 'not_a_partner', 'This account is not on a partner company. Ask the company owner to add your email, or apply at /account#partners.');

/** Who is asking, and for which company. Also: on a test server that accepts the sample code 123456, only sample companies open. */
export async function partnerOf(db: Db, me: { id: string; email: string }): Promise<Partner> {
  const [u] = await db.select().from(user).where(eq(user.id, me.id));
  if (!u || !u.emailVerified || u.isAnonymous || u.deletedAt) throw notPartner();
  const rows = await db
    .select({ m: partnerMember, p: provider })
    .from(partnerMember)
    .innerJoin(provider, eq(provider.id, partnerMember.providerId))
    .where(and(eq(partnerMember.email, u.email.toLowerCase()), isNull(partnerMember.removedAt)))
    .orderBy(asc(partnerMember.createdAt));
  const row = rows[0];
  if (!row) throw notPartner();
  if (sandboxCodes() && !row.p.sample)
    throw new ApiError(403, 'panel_closed_here', 'The partner panel does not open on a test site that accepts sample sign-in codes.');
  return { userId: u.id, email: u.email, role: row.m.role as Partner['role'], company: row.p, memberId: row.m.id };
}

const canOffer = (p: Partner) => p.role === 'owner' || p.role === 'staff';

/**
 * Ride2Room's numbers and rule wording for the panel (shares, levels, penalties ...). They live only in the database
 * (setting rows whose key starts with "rules."), are given only to a signed-in partner, and are never in this code.
 */
export async function rulesFor(db: Db) {
  const rows = await db.select().from(setting).where(like(setting.key, 'rules.%'));
  const out: Record<string, unknown> = {};
  for (const r of rows) out[r.key.slice('rules.'.length)] = r.value;
  return out;
}

export async function partnerMe(db: Db, p: Partner) {
  // Demo activity (ADR 0039): made-up rides for the sample car company, labelled in the panel.
  const demo = demoOn() && p.company.id === DEMO_COMPANY && p.company.sample;
  if (demo) await ensureDemo(db).catch((e) => console.error('demo skipped', e instanceof Error ? e.message : e));
  return {
    demo,
    company: { id: p.company.id, name: p.company.name, service: p.company.service, sample: p.company.sample, listing: p.company.listing },
    role: p.role,
    email: p.email,
    rules: await rulesFor(db),
  };
}

/* ---------- requests and offers ---------- */

export function requestForPartner(r: typeof transferRequest.$inferSelect) {
  // What a company needs to price the ride. Who the traveller is stays hidden until a booking is paid.
  const road = r.kind === 'hourly' ? null : findRoad(r.fromPlace, r.toPlace);
  // The site's fixed price is for a plain one-way ride; for stops, a return trip or hours the company prices it all.
  const fixed = road && plainTrip(r) ? price(road, r.car as CarType, r.level as Level) : null;
  return {
    city: r.city,
    km: road?.km ?? null,
    minutes: road?.minutes ?? null,
    /** The areas of the two ends (airport, city, Absheron, further) that price rules use (ADR 0035); null when not known. */
    areas: areaOf(r.fromPlace) && (r.kind === 'hourly' || areaOf(r.toPlace)) ? [areaOf(r.fromPlace), r.kind === 'hourly' ? areaOf(r.fromPlace) : areaOf(r.toPlace)] : null,
    /** The site's fixed price for this road and car, when there is one: a guide, not a rule (for Ride now, the price). */
    fixedPrice: fixed,
    /**
     * now: Ride now (ADR 0032). The traveller wants a car in a few minutes at the fixed price; the first company to
     * take it gets it. Otherwise "offers" (or "fixed").
     */
    mode: r.mode,
    id: r.id,
    ref: r.ref,
    from: r.fromPlace,
    to: r.toPlace,
    pickupAt: r.pickupAt.toISOString(),
    car: r.car,
    level: r.level,
    people: r.people,
    bags: r.bags,
    /** Every piece by size (null on requests made before sizes were asked). The driver prices with it. */
    luggage: r.luggage,
    childSeats: r.childSeats,
    needs: r.needs,
    flight: r.flight,
    note: r.note,
    /** The trip's shape (ADR 0024): price the whole of it, all stops, waiting, the way back or the hours included. */
    kind: r.kind,
    hours: r.hours,
    outsideCity: r.outsideCity,
    returnAt: r.returnAt?.toISOString() ?? null,
    sameDriverBack: r.sameDriverBack,
    stops: r.stops,
    trip: tripName(r),
    offersCloseAt: r.offersCloseAt.toISOString(),
  };
}

function offerForPartner(o: typeof offer.$inferSelect, now: Date) {
  return {
    id: o.id,
    requestId: o.requestId,
    total: o.totalMinor / 100,
    currency: o.currency,
    carModel: o.carModel,
    carYear: o.carYear,
    payOnSite: o.payOnSite,
    freeWaitMinutes: o.freeWaitMinutes,
    status: o.status === 'active' && o.expiresAt <= now ? 'expired' : o.status,
  };
}

function onlyTransfers(p: Partner) {
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'Requests for rides are for transfer companies.');
}

export async function openRequests(db: Db, p: Partner, now = new Date()) {
  onlyTransfers(p);
  const rows = await db
    .select()
    .from(transferRequest)
    .where(and(eq(transferRequest.status, 'open'), gt(transferRequest.offersCloseAt, now)))
    .orderBy(asc(transferRequest.pickupAt));
  const mine = rows.length
    ? await db
        .select()
        .from(offer)
        // A part's share of a whole-way price (ADR 0040) is not the company's price for that ride alone.
        .where(and(eq(offer.providerId, p.company.id), inArray(offer.requestId, rows.map((r) => r.id)), isNull(offer.wayOfferId)))
    : [];
  // The price the company's own rules put on each request, ready to send (ADR 0035). Worked out here, never in the page.
  const set = await loadRules(db, p.company.id);
  // The work area (ADR 0038): requests outside it are not shown, unless the company already sent a price.
  const area = await loadArea(db, p.company.id);
  const cars = set.rules.length ? await readyCars(db, p.company.id) : [];
  const cap = set.rules.length ? await getSetting<CapacityTable>(db, 'transfer.capacity').catch(() => null) : null;
  // Requests of made-up demo travellers (ADR 0039) reach only sample companies.
  const demoIds = p.company.sample
    ? new Set<string>()
    : new Set(
        rows.length
          ? (await db.select({ id: user.id }).from(user).where(and(eq(user.demo, true), inArray(user.id, [...new Set(rows.map((r) => r.customerId))])))).map((u) => u.id)
          : [],
      );
  // Only requests of the cities the company works in (ADR 0053).
  const shown = rows.filter((r) => servesCity(p.company.cities, r.city) && !demoIds.has(r.customerId) && (inArea(area, r) || mine.some((x) => x.requestId === r.id)));
  return shown.map((r) => {
    const o = mine.find((x) => x.requestId === r.id);
    const d = cap ? priceFromRules(set, cars, r, cap, now) : null;
    return {
      ...requestForPartner(r),
      myOffer: o ? offerForPartner(o, now) : null,
      fromRules: d && !('skip' in d) ? { total: d.total, ruleId: d.ruleId, carId: d.car.id } : null,
    };
  });
}

export const OfferInput = z
  .object({
    total: z.number().positive().max(100000),
    carModel: z.string().trim().min(2).max(60),
    carYear: z.number().int().min(2000).max(2100),
    /** One of the company's own listed cars (ADR 0048): its model and year are used, and its checked photos show. */
    carId: z.string().min(1).max(60).optional(),
    payOnSite: z.boolean().default(false),
    /** The driver ticks that they saw every piece of luggage by size and that it fits their car (Del, 2026-12-28). */
    luggageChecked: z.boolean().optional(),
  })
  .strict();

export const LEVEL_YEAR: Record<string, number> = { economy: 2018, comfort: 2021, premium: 2024 };

export async function sendOffer(db: Db, p: Partner, requestId: string, input: z.infer<typeof OfferInput>, now = new Date()) {
  onlyTransfers(p);
  if (!canOffer(p)) throw new ApiError(403, 'role_cannot_offer', 'Only the owner or office staff can send prices.');
  const [r] = await db.select().from(transferRequest).where(eq(transferRequest.id, requestId));
  // Made-up demo travellers' requests (ADR 0039) do not exist for real companies, as in their list.
  if (!r || !servesCity(p.company.cities, r.city) || (!p.company.sample && (await isDemoCustomer(db, r.customerId)))) throw notFound('request');
  if (r.status !== 'open' || r.offersCloseAt <= now) throw new ApiError(409, 'request_closed', 'This request is not taking offers any more.');
  // A listed car: the price is for that car, so its own model and year count (and its photos show to the traveller).
  if (input.carId) {
    const [c] = await db.select().from(partnerCar).where(and(eq(partnerCar.id, input.carId), eq(partnerCar.providerId, p.company.id), ne(partnerCar.status, 'removed')));
    if (!c) throw notFound('car');
    if (c.car !== r.car) throw new ApiError(422, 'car_type_differs', `This request is for a ${r.car}.`);
    const rank: Record<string, number> = { economy: 0, comfort: 1, premium: 2 };
    if ((rank[c.level] ?? 0) < (rank[r.level] ?? 0)) throw new ApiError(422, 'car_level_differs', `This request is for ${r.level} or better.`);
    input = { ...input, carModel: c.model.split(',')[0]!.trim().slice(0, 60), carYear: c.year };
  }
  // The car must meet the level the traveller asked for (approved classes: Economy 2018+, Comfort 2021+, Premium 2024+).
  if (input.carYear < (LEVEL_YEAR[r.level] ?? 2018))
    throw new ApiError(422, 'car_too_old', `A ${r.level} ride needs a car from ${LEVEL_YEAR[r.level]} or newer.`);
  // Whether the bags fit is the driver's call, so they must confirm the stated luggage before any price.
  if (r.luggage && input.luggageChecked !== true)
    throw new ApiError(422, 'luggage_not_checked', 'Check the luggage list and confirm it fits your car before you send a price.');
  const [already] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.requestId, r.id), eq(offer.providerId, p.company.id), isNull(offer.wayOfferId), inArray(offer.status, ['active', 'held', 'taken'])));
  if (already) throw new ApiError(409, 'already_offered', 'You already sent a price for this request. Withdraw it first to send a new one.');
  const luggage = r.luggage ? { luggageChecked: r.luggage } : {};
  const o = r.mode === 'now' ? await takeRideNow(db, r, p, input, now, luggage) : await insertOffer(db, r, p.company.id, input, `user:${p.userId}`, now, luggage);
  // The traveller hears of a company's own price at their checked sign-in address (ADR 0031); a failed email changes nothing.
  // Manual offers are visible at once (insertOffer sets visibleAt to now). One email per company per request: a price
  // withdrawn and sent again does not write again.
  await quietly(async () => {
    if (r.mode === 'now') return; // Ride now: the traveller's page is already waiting for the yes
    const mine = await db.select({ id: offer.id }).from(offer).where(and(eq(offer.requestId, r.id), eq(offer.providerId, p.company.id)));
    if (mine.length > 1) return;
    const to = await travellerEmail(db, r.customerId);
    if (to)
      await sendNotice(
        to,
        `A new offer for your ride: ${tripName(r)}`,
        `${p.company.name} offers ${input.total} AZN for the whole car. See the offers and choose at ${SITE_URL}/baku/transfers?request=${r.id} (sign in with this email). Request ${r.ref}.`,
      );
  });
  return offerForPartner(o, now);
}

/**
 * Ride now (ADR 0032): the company takes the ride at the site's fixed price, and only the first company gets it.
 * Decided under the request's row lock, so two companies pressing at once cannot both take it.
 */
async function takeRideNow(
  db: Db,
  r: typeof transferRequest.$inferSelect,
  p: Partner,
  input: z.infer<typeof OfferInput>,
  now: Date,
  extra: Record<string, unknown>,
) {
  const fixed = requestForPartner(r).fixedPrice;
  if (fixed === null || input.total !== fixed)
    throw new ApiError(422, 'ride_now_fixed_price', `Ride now is at the fixed price: send ${fixed} AZN to take it.`);
  return db.transaction(async (tx) => {
    const [locked] = await tx.select().from(transferRequest).where(eq(transferRequest.id, r.id)).for('update');
    if (!locked || locked.status !== 'open' || locked.offersCloseAt <= now) throw new ApiError(409, 'request_closed', 'This request is not taking offers any more.');
    // The traveller already chose a yes (a hold still in its time, or paid): the ride is theirs with that company.
    const [chosen] = await tx
      .select({ id: booking.id })
      .from(booking)
      .where(and(eq(booking.requestId, r.id), or(eq(booking.status, 'paid'), and(eq(booking.status, 'held'), gt(booking.holdUntil, now)))));
    if (chosen) throw new ApiError(409, 'ride_now_taken', 'Another driver already took this ride.');
    const others = await tx
      .select({ id: offer.id, status: offer.status, sample: provider.sample })
      .from(offer)
      .innerJoin(provider, eq(offer.providerId, provider.id))
      .where(and(eq(offer.requestId, r.id), inArray(offer.status, ['active', 'held', 'taken'])));
    // A sample company's yes gives way to a real company that has not been chosen yet (sample companies are stand-ins).
    if (others.some((o) => !o.sample || o.status !== 'active')) throw new ApiError(409, 'ride_now_taken', 'Another driver already took this ride.');
    for (const o of others) {
      // The traveller may be holding this sample offer at this very moment: if it is no longer active, they chose it.
      const gone = await tx
        .update(offer)
        .set({ status: 'withdrawn' })
        .where(and(eq(offer.id, o.id), eq(offer.status, 'active')))
        .returning({ id: offer.id });
      if (!gone.length) throw new ApiError(409, 'ride_now_taken', 'Another driver already took this ride.');
      await record(tx, 'offer', o.id, 'offer.withdrawn', 'system', { reason: 'ride_now_taken_by_real_company' });
    }
    return insertOffer(tx as unknown as Db, locked, p.company.id, input, `user:${p.userId}`, now, { ...extra, rideNow: true });
  });
}

/** Writes an offer and its event. Shared by a person's offer and the company's automatic prices. */
export async function insertOffer(
  db: Db,
  r: typeof transferRequest.$inferSelect,
  providerId: string,
  input: { total: number; carModel: string; carYear: number; payOnSite: boolean; carId?: string | null },
  by: string,
  now: Date,
  extra: Record<string, unknown> = {},
  auto = false,
) {
  const freeCancelHours = await getSetting<number>(db, 'transfer.free_cancel_hours');
  const freeWait = await getSetting<number>(db, /airport|gyd/i.test(r.fromPlace) ? 'transfer.free_wait_minutes.airport' : 'transfer.free_wait_minutes.elsewhere');
  const id = newId();
  const totalMinor = Math.round(input.total * 100);
  // A part of a trip from the planner: the price holds for two days, so a whole trip can be chosen together (ADR 0040).
  const usual = Math.max(r.offersCloseAt.getTime(), now.getTime()) + 24 * 3600e3;
  const holdHours = r.tripId ? await getSetting<number>(db, 'trip.price_hold_hours') : 0;
  const expiresAt = new Date(r.tripId ? Math.min(usual, now.getTime() + holdHours * 3600e3) : usual);
  const [o] = await db
    .insert(offer)
    .values({
      id,
      requestId: r.id,
      providerId,
      totalMinor,
      currency: currencyOf(r.city),
      carModel: input.carModel,
      carYear: input.carYear,
      carId: input.carId ?? null,
      freeWaitMinutes: freeWait,
      payOnSite: input.payOnSite,
      // Ride now: free to cancel for a few minutes only, then the driver is on the way (ADR 0032).
      freeCancelUntil: r.mode === 'now' ? new Date(now.getTime() + NOW_FREE_CANCEL_MS) : new Date(r.pickupAt.getTime() - freeCancelHours * 3600e3),
      visibleAt: now,
      expiresAt,
      status: 'active',
      auto,
    })
    .returning();
  await record(db, 'offer', id, 'offer.sent', by, { providerId, totalMinor, currency: currencyOf(r.city), ...extra, ...(auto ? { auto: true } : {}) });
  return o!;
}

export async function withdrawOffer(db: Db, p: Partner, offerId: string, now = new Date()) {
  if (!canOffer(p)) throw new ApiError(403, 'role_cannot_offer', 'Only the owner or office staff can change prices.');
  const [o] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.id, offerId), eq(offer.providerId, p.company.id)));
  if (!o) throw notFound('offer');
  if (o.status !== 'active') throw new ApiError(409, 'offer_not_active', 'A price the traveller has taken cannot be withdrawn here.');
  const [w] = await db.update(offer).set({ status: 'withdrawn' }).where(eq(offer.id, o.id)).returning();
  await record(db, 'offer', o.id, 'offer.withdrawn', `user:${p.userId}`, {});
  return offerForPartner(w!, now);
}

export async function myOffers(db: Db, p: Partner, now = new Date()) {
  const rows = await db
    .select({ o: offer, r: transferRequest })
    .from(offer)
    .innerJoin(transferRequest, eq(transferRequest.id, offer.requestId))
    // Shares of a whole-way price are listed with that price (GET /partner/way/requests), not as single offers,
    // until the traveller takes one: then that ride is won like any other, marked as part of a whole trip.
    .where(and(eq(offer.providerId, p.company.id), or(isNull(offer.wayOfferId), eq(offer.status, 'taken'))))
    .orderBy(desc(offer.createdAt));
  return rows.map(({ o, r }) => ({ ...offerForPartner(o, now), wholeTrip: !!o.wayOfferId, request: requestForPartner(r) }));
}

/** Bookings the company won. The traveller's name and phone appear only once the booking is paid. */
export async function myBookings(db: Db, p: Partner) {
  const rows = await db
    .select({ b: booking, o: offer, r: transferRequest })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(and(eq(offer.providerId, p.company.id), inArray(booking.status, ['paid', 'completed', 'cancelled'])))
    .orderBy(asc(transferRequest.pickupAt));
  const rides = await ridesOf(db, p.company.id);
  const history = await bookingHistory(db, p.company.id, rows.map(({ b, o }) => ({ bookingId: b.id, offerId: o.id, customer: b.customerId })));
  return rows.map(({ b, o, r }) => ({
    id: b.id,
    ref: b.ref,
    status: b.status,
    total: b.totalMinor / 100,
    currency: b.currency,
    car: { model: o.carModel, year: o.carYear },
    /** An automatic price was booked before anyone looked at the bags: the company confirms they fit. */
    luggageToConfirm: o.auto && !!r.luggage && !b.luggageConfirmedAt && b.status === 'paid',
    luggageConfirmedAt: b.luggageConfirmedAt?.toISOString() ?? null,
    ride: requestForPartner(r),
    passenger: b.status === 'paid' || b.status === 'completed' ? { name: b.passengerName, phone: b.passengerPhone } : null,
    /** Who drives which car, and how far the ride is (never the traveller's code). */
    driveBy: (({ step, carId, driverId, leg }) => ({ step, carId, driverId, leg }))(rides.get(b.id) ?? { step: null, carId: null, driverId: null, leg: null }),
    /** What happened, oldest first, from the append-only events (words only: no codes, no personal data). */
    history: history.get(b.id) ?? [],
  }));
}

const HISTORY_WORDS: Record<string, string> = {
  'offer.sent': 'Offer sent',
  'booking.held': 'The traveller chose this offer',
  'booking.paid': 'Paid by the traveller to Ride2Room',
  'booking.luggage_confirmed': 'Bags confirmed: they fit',
  'booking.luggage_does_not_fit': 'Bags said not to fit: support calls about another car',
  'booking.ride_assigned': 'Given to a driver and car',
  'booking.ride_reassigned': 'Driver or car changed',
  'booking.ride_on_way': 'Driver on the way',
  'booking.ride_arrived': 'Driver at the pickup',
  'booking.ride_on_board': 'Traveller on board',
  'booking.ride_leg_done': 'First road done, way back next',
  'booking.ride_done': 'Ride done',
  'booking.ride_wrong_code': 'A wrong traveller code was typed',
  'booking.cancelled': 'Cancelled',
};

/**
 * A booking's story for the company, from the event table (ADR 0005: history is append-only). Who did it is told as
 * the company (someone on its team), "the traveller" or "Ride2Room"; never a code, a phone number or an email.
 */
export async function bookingHistory(db: Db, providerId: string, items: { bookingId: string; offerId: string; customer: string | null }[]) {
  const out = new Map<string, { text: string; by: 'company' | 'traveller' | 'ride2room'; at: string }[]>();
  if (!items.length) return out;
  const ofBooking = new Map(items.map((i) => [i.bookingId, i]));
  const byOffer = new Map(items.map((i) => [i.offerId, i]));
  const rows = await db
    .select()
    .from(event)
    .where(
      or(
        and(eq(event.entity, 'booking'), inArray(event.entityId, [...ofBooking.keys()])),
        and(eq(event.entity, 'offer'), eq(event.type, 'offer.sent'), inArray(event.entityId, [...byOffer.keys()])),
      ),
    )
    .orderBy(asc(event.at));
  // A person counts as the company only when their email is (or was) on this company's team; anyone else
  // (support, admin) is Ride2Room.
  const personOf = (a: string) => (a.startsWith('user:') ? a.slice(5) : a.startsWith('partner:') ? a.slice(8) : null);
  const people = [...new Set(rows.map((e) => personOf(e.actor)).filter((x): x is string => !!x))];
  const team = new Set<string>();
  if (people.length) {
    const emails = new Set(
      (await db.select({ email: partnerMember.email }).from(partnerMember).where(eq(partnerMember.providerId, providerId))).map((m) => m.email.toLowerCase()),
    );
    for (const u of await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.id, people)))
      if (emails.has(u.email.toLowerCase())) team.add(u.id);
  }
  for (const e of rows) {
    const it = e.entity === 'booking' ? ofBooking.get(e.entityId) : byOffer.get(e.entityId);
    let text = HISTORY_WORDS[e.type];
    if (!it || !text) continue;
    if (e.type === 'offer.sent' && e.data && (e.data as { auto?: boolean }).auto) text = 'Offer sent automatically by your prices';
    const by =
      e.actor === `user:${it.customer}` ? 'traveller' : team.has(personOf(e.actor) ?? '') || e.actor === `provider:${providerId}` ? 'company' : 'ride2room';
    const list = out.get(it.bookingId) ?? [];
    list.push({ text, by, at: e.at.toISOString() });
    out.set(it.bookingId, list);
  }
  return out;
}

export const LuggageAnswer = z.object({ fits: z.boolean() }).strict();

/**
 * The company's answer about the bags on a booked automatic price. Anyone on the company may give it (the driver too).
 * "Fits" is recorded once. "Does not fit" is recorded for support, who follow the luggage rules (another car with the
 * traveller's consent, or a replacement); this call does not change the booking itself.
 */
export async function confirmLuggage(db: Db, p: Partner, bookingId: string, input: z.infer<typeof LuggageAnswer>, now = new Date()) {
  onlyTransfers(p);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ b: booking, o: offer, r: transferRequest })
      .from(booking)
      .innerJoin(offer, eq(offer.id, booking.offerId))
      .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
      .where(and(eq(booking.id, bookingId), eq(offer.providerId, p.company.id), inArray(booking.status, ['paid', 'completed', 'cancelled'])))
      .for('update', { of: booking });
    if (!row) throw notFound('booking');
    const { b, o, r } = row;
    if (!o.auto || !r.luggage) throw new ApiError(409, 'nothing_to_confirm', 'This booking was priced by a person who already saw the luggage.');
    if (b.status !== 'paid') throw new ApiError(409, 'booking_not_active', `This booking is ${b.status}.`);
    if (b.luggageConfirmedAt) return { id: b.id, luggageConfirmedAt: b.luggageConfirmedAt.toISOString(), fits: true };
    if (input.fits) {
      await tx.update(booking).set({ luggageConfirmedAt: now }).where(and(eq(booking.id, b.id), isNull(booking.luggageConfirmedAt)));
      await record(tx, 'booking', b.id, 'booking.luggage_confirmed', `user:${p.userId}`, { luggage: r.luggage });
      return { id: b.id, luggageConfirmedAt: now.toISOString(), fits: true };
    }
    await record(tx, 'booking', b.id, 'booking.luggage_does_not_fit', `user:${p.userId}`, { luggage: r.luggage });
    return { id: b.id, luggageConfirmedAt: null, fits: false, next: 'Ride2Room support will call you about another car. The traveller is not charged more for bags they stated.' };
  });
}

/* ---------- Partner with us ---------- */

export const ApplicationInput = z
  .object({
    service: z.enum(['transfer', 'hotel', 'ticket', 'tour']),
    company: z.string().trim().min(2).max(120),
    contactName: z.string().trim().max(80).optional(),
    email: z.string().trim().email().max(200),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/)
      .optional(),
    size: z.string().trim().max(40).optional(),
    note: z.string().trim().max(2000).optional(),
    /** The invite code from another company's link (ADR 0046). */
    referCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{4,16}$/)
      .transform((x) => x.toUpperCase())
      .optional(),
  })
  .strict();

type Me = { id: string; email: string } | null;

/** Which email a signed-in person has proven with a code, or null (no sign-in, guest, deleted account). */
async function provenEmail(db: Db, me: Me): Promise<string | null> {
  if (!me) return null;
  const [u] = await db.select().from(user).where(eq(user.id, me.id));
  if (!u || !u.emailVerified || u.isAnonymous || u.deletedAt) return null;
  return u.email.toLowerCase();
}

const emailCheck = () => (sandboxCodes() ? 'sample_code' : 'code');

/**
 * "Partner with us". Anyone may send it, but nobody can name someone else's email: the application waits until the
 * applicant signs in with a code sent to that email (or already was signed in with it). Staff cannot approve it before.
 */
export async function applyAsPartner(db: Db, input: z.infer<typeof ApplicationInput>, me: Me = null) {
  const id = newId();
  const email = input.email.toLowerCase();
  const proven = (await provenEmail(db, me)) === email;
  await db.insert(partnerApplication).values({ id, ...input, email, status: 'new', emailCheck: proven ? emailCheck() : null });
  await record(db, 'partner_application', id, 'partner_application.sent', 'public', { service: input.service });
  if (proven) await record(db, 'partner_application', id, 'partner_application.email_checked', `user:${me!.id}`, { how: emailCheck() });
  return { id, status: 'new', emailChecked: proven, ...(proven ? {} : { next: confirmHint(id) }) };
}

const confirmHint = (id: string) =>
  `Sign in with an email code sent to the address in the application (POST /api/auth/email-otp/send-verification-otp, then /api/auth/sign-in/email-otp), then POST /api/v1/partner-applications/${id}/confirm-email.`;

/** The applicant shows the email is theirs by being signed in with it. Other people get the same "not found" answer. */
export async function confirmApplicationEmail(db: Db, id: string, me: Me) {
  const email = await provenEmail(db, me);
  const [a] = await db.select().from(partnerApplication).where(eq(partnerApplication.id, id));
  if (!a || !email || a.email !== email) throw notFound('application');
  if (!needsCheck(a.emailCheck)) return { id, emailChecked: true };
  await db.update(partnerApplication).set({ emailCheck: emailCheck() }).where(eq(partnerApplication.id, id));
  await record(db, 'partner_application', id, 'partner_application.email_checked', `user:${me!.id}`, { how: emailCheck() });
  return { id, emailChecked: true };
}

/** A check is still needed when there is none, or when the only one was made with the sample code and real codes are on now. */
const needsCheck = (current: string | null) => !current || (current === 'sample_code' && emailCheck() === 'code');

/**
 * Applications sent with my email that still need my check. Signing in proves the email is mine, not that I applied:
 * anyone can type my email into the form. So the page asks "Did you apply for <company>?" and only a yes confirms.
 */
export async function myWaitingApplications(db: Db, me: Me) {
  const email = await provenEmail(db, me);
  if (!email) return { applications: [] };
  const rows = await db
    .select()
    .from(partnerApplication)
    .where(and(eq(partnerApplication.email, email), eq(partnerApplication.status, 'new')))
    .orderBy(desc(partnerApplication.createdAt))
    .limit(20);
  return {
    applications: rows.filter((a) => needsCheck(a.emailCheck)).map((a) => ({ id: a.id, company: a.company, service: a.service, sentAt: a.createdAt })),
  };
}

/** "Not me": someone used my email without asking. The application is closed, kept in the history, and never approved. */
export async function disownApplication(db: Db, id: string, me: Me) {
  const email = await provenEmail(db, me);
  const [a] = await db
    .update(partnerApplication)
    .set({ status: 'withdrawn' })
    .where(and(eq(partnerApplication.id, id), eq(partnerApplication.status, 'new'), eq(partnerApplication.email, email ?? '')))
    .returning();
  if (!a || !email) throw notFound('application');
  await record(db, 'partner_application', id, 'partner_application.not_mine', `user:${me!.id}`, {});
  return { id, status: 'withdrawn' };
}
