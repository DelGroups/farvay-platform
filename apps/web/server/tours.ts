import { currencyOf } from '@/lib/destinations';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  GROUP_MIN,
  GROUP_START_PLACE,
  LANGS,
  TOURS,
  TOUR_CARS,
  bagPoints,
  freeCancelUntil,
  groupGoes,
  groupPrice,
  inSeason,
  privatePrice,
  sampleSold,
  startAt,
  startMoment,
  tourById,
  type Tour,
  type TourBags,
  SAMPLE_TOUR_COMPANIES,
  tourCity,
} from '@/lib/tours';
import { bakuToday } from '@/lib/hotels';
import { SITE_URL } from '@/lib/site';
import type { Db } from './db';
import { partnerMember, provider, tourBooking, tourOffer, tourPayment, user } from './db/schema';
import { sendNotice } from './email';
import { ApiError, notFound } from './errors';
import { record } from './events';
import { newId, newRef } from './ids';
import { CONTACT } from './reviews';
import { wantRequestMail } from './partner/prefs';
import { getSetting } from './settings';

/*
 * Tours from Baku (ADR 0027). A small group is booked at once at its fixed price and paid on the payment provider's
 * page. A private tour is a request: tour companies answer with their own price within 6 hours, the traveller chooses
 * one and pays. Until real tour companies join, the page's three sample companies answer (marked sample).
 */

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
const actor = (userId: string) => `user:${userId}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const OPEN_PRIVATE_MAX = 10;


/* ---------- catalogue ---------- */

function tourView(t: Tour) {
  return {
    id: t.id,
    name: t.name,
    days: t.days,
    km: t.km,
    start: t.start,
    back: t.back,
    months: t.months,
    group: t.group ? { pricePerAdult: t.group.price, pricePerChild: Math.ceil(t.group.price / 2), weekdays: t.group.days, maxPeople: t.group.max, goesWith: GROUP_MIN, meet: GROUP_START_PLACE } : null,
    private: { suv: { about: t.private.suv, people: TOUR_CARS.suv.people }, van: { about: t.private.van, people: TOUR_CARS.van.people }, nightPerPerson: t.nightPerPerson || null },
    freeCancel: t.days === 2 ? 'until 3 days before the start' : 'until 24 hours before the start',
    currency: currencyOf(tourCity(t)),
    links: { self: `/api/v1/tours/${t.id}`, page: `/baku/tours#tour-${t.id}` },
  };
}

export function listTours() {
  return { tours: TOURS.map(tourView), currency: currencyOf(null), sample: true, languages: LANGS };
}

/** People in a group on a day: the page's sample plus what Ride2Room sold (paid, or waiting for payment). */
async function groupTaken(db: Db | Tx, t: Tour, day: string, now: Date) {
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum(${tourBooking.adults} + ${tourBooking.children}), 0)` })
    .from(tourBooking)
    .where(
      and(
        eq(tourBooking.tourId, t.id),
        eq(tourBooking.day, day),
        eq(tourBooking.mode, 'group'),
        sql`(${tourBooking.status} = 'paid' or (${tourBooking.status} = 'awaiting_payment' and ${tourBooking.dueAt} > ${now.toISOString()}))`,
      ),
    );
  return sampleSold(t, day) + Number(row?.n ?? 0);
}

function closedWhy(t: Tour, day: string, now: Date) {
  if (!DAY.test(day)) return 'Give the day as YYYY-MM-DD.';
  if (day <= bakuToday(now)) return 'Tours are booked from tomorrow on.';
  if (!inSeason(t, day)) return `${t.name} goes only from April to November: the road is often closed by snow.`;
  return null;
}

export async function tourOnDay(db: Db, id: string, day: string | null, now = new Date()) {
  const t = tourById(id);
  if (!t) throw notFound('tour');
  const d = day ?? bakuToday(now);
  if (!DAY.test(d)) throw new ApiError(422, 'bad_day', 'Give the day as YYYY-MM-DD.');
  const why = closedWhy(t, d, now);
  const group = t.group
    ? await (async () => {
        const taken = await groupTaken(db, t, d, now);
        const goes = !why && groupGoes(t, d);
        return { goes, seatsLeft: goes ? Math.max(0, t.group!.max - taken) : 0, booked: goes ? taken : 0, goesWith: GROUP_MIN };
      })()
    : null;
  return { tour: tourView(t), day: d, open: !why, why, group, freeCancelUntil: freeCancelUntil(t, d, t.start).toISOString() };
}

/* ---------- booking ---------- */

const Bags = z
  .object({
    cabin: z.number().int().min(0).max(12).default(0),
    medium: z.number().int().min(0).max(12).default(0),
    large: z.number().int().min(0).max(12).default(0),
    xl: z.number().int().min(0).max(12).default(0),
    stroller: z.number().int().min(0).max(4).default(0),
    sport: z.number().int().min(0).max(4).default(0),
    /** True when nobody has a suitcase. One of the two is required: bags are never left unsaid. */
    none: z.boolean().default(false),
  })
  .strict();

export const TourBookingInput = z
  .object({
    tour: z.string().min(1).max(40),
    mode: z.enum(['private', 'group']),
    day: z.string().regex(DAY),
    adults: z.number().int().min(1).max(16),
    children: z.number().int().min(0).max(15).default(0),
    /** Private only: suv (up to 3 people) or van (up to 6). */
    car: z.enum(['suv', 'van']).optional(),
    /** Private only: minutes earlier or later than the usual start, in half hours. */
    shift: z.union([z.literal(-60), z.literal(-30), z.literal(0), z.literal(30), z.literal(60)]).default(0),
    lang: z.enum(LANGS).default('English'),
    bags: Bags,
    /** Private only: the hotel or street where the car comes. */
    place: z.string().trim().min(3).max(160).optional(),
    note: z.string().trim().max(300).optional(),
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(200),
    /** Group only: the total the person saw, in the city's currency. A different price now is refused rather than charged. */
    expectedTotal: z.number().nonnegative().optional(),
  })
  .strict();
type BookingIn = z.infer<typeof TourBookingInput>;

function checkInput(input: BookingIn, now: Date) {
  const t = tourById(input.tour);
  if (!t) throw notFound('tour');
  const why = closedWhy(t, input.day, now);
  if (why) throw new ApiError(422, 'not_bookable', why);
  const people = input.adults + input.children;
  const { none, ...rest } = input.bags;
  const bags: TourBags = rest;
  const points = bagPoints(bags);
  if (!points && !none) throw new ApiError(422, 'bags_needed', 'Say how many bags you have and how big they are, or that you have none.');
  if (points && none) throw new ApiError(422, 'bags_needed', 'Bags are listed and "none" is set. Choose one.');
  if (input.mode === 'group') {
    if (!t.group) throw new ApiError(422, 'no_group', `${t.name} goes only as a private tour.`);
    if (!groupGoes(t, input.day)) throw new ApiError(422, 'no_group_that_day', `The small group goes on other days of the week.`);
    if (people > t.group.max) throw new ApiError(422, 'too_many_people', `A group takes up to ${t.group.max} people.`);
    if (input.car || input.place || input.shift) throw new ApiError(422, 'private_only_fields', 'car, place and shift are for private tours.');
    if (points > people * 2 || bags.sport) throw new ApiError(422, 'bags_too_many', `In a small group there is room for one medium suitcase each. Take fewer, or choose a private tour.`);
    return { t, people, bags, points, car: null, start: t.start };
  }
  if (people > TOUR_CARS.van.people) throw new ApiError(422, 'too_many_people', 'A private tour takes up to 6 people: the guide takes a seat.');
  const car = people > TOUR_CARS.suv.people ? 'van' : (input.car ?? 'suv');
  if (input.car && input.car !== car) throw new ApiError(422, 'over_capacity', `An SUV takes up to ${TOUR_CARS.suv.people} people with the guide. Choose the van.`);
  if (points > TOUR_CARS[car].points)
    throw new ApiError(422, 'bags_too_many', car === 'suv' ? 'These bags don’t fit in the SUV. Choose the van, or take fewer bags.' : 'These bags don’t fit in one van. Take fewer or smaller bags.');
  if (!input.place) throw new ApiError(422, 'place_needed', 'Type the hotel or the street where the car comes.');
  if (input.expectedTotal !== undefined) throw new ApiError(422, 'group_only_field', 'expectedTotal is for group tours: private prices come from the companies.');
  return { t, people, bags, points, car, start: startAt(t, input.shift) };
}

/** Phone numbers, emails and links are taken out of words a company reads: contact goes through Ride2Room. */
const clean = (s: string | undefined) => (s ? s.replace(new RegExp(CONTACT.source, 'gi'), '[removed]') : null);

export function bookingView(b: typeof tourBooking.$inferSelect, offers: (typeof tourOffer.$inferSelect)[] = [], names: Map<string, { name: string; rating: number | null; reviews: number; sample: boolean }> = new Map(), now = new Date()) {
  const t = tourById(b.tourId);
  const status = b.status === 'awaiting_payment' && b.dueAt && b.dueAt <= now ? 'expired' : b.status;
  return {
    id: b.id,
    ref: b.ref,
    status,
    tour: { id: b.tourId, name: t?.name ?? b.tourId, days: t?.days ?? 1 },
    mode: b.mode,
    day: b.day,
    start: b.startAt,
    adults: b.adults,
    children: b.children,
    car: b.car,
    lang: b.lang,
    bags: b.bags,
    meet: b.mode === 'group' ? GROUP_START_PLACE : b.place,
    name: b.guestName,
    email: b.guestEmail,
    total: b.totalMinor === null ? null : b.totalMinor / 100,
    currency: b.currency,
    payBy: status === 'awaiting_payment' ? b.dueAt : null,
    offersUntil: status === 'asking' ? b.answerBy : null,
    freeCancelUntil: b.freeCancelUntil,
    company: b.providerId ? (names.get(b.providerId)?.name ?? null) : null,
    offers: offers.map((o) => {
      const c = names.get(o.providerId);
      return {
        id: o.id,
        company: { id: o.providerId, name: c?.name ?? o.providerId, rating: c?.rating ? c.rating / 10 : null, tours: c?.reviews ?? 0, reviews: c?.reviews ?? 0, sample: c?.sample ?? false },
        price: o.priceMinor / 100,
        includes: o.detail,
        status: o.status === 'open' && o.validUntil <= now ? 'ended' : o.status,
        validUntil: o.validUntil,
      };
    }),
    links: {
      self: `/api/v1/tours/bookings/${b.id}`,
      cancel: `/api/v1/tours/bookings/${b.id}/cancel`,
      page: `/baku/tours#tour-${b.tourId}`,
    },
  };
}

/** Sample companies answer a private request at once, with the page's prices, while the setting is on. */
async function sampleOffers(tx: Tx, b: typeof tourBooking.$inferSelect, t: Tour, now: Date) {
  if (!(await getSetting<boolean>(tx as unknown as Db, 'tour.sample_answers'))) return;
  const base = privatePrice(t, b.car as 'suv' | 'van', b.adults + b.children);
  const hours = await getSetting<number>(tx as unknown as Db, 'tour.offer_hours');
  for (const c of SAMPLE_TOUR_COMPANIES) {
    const price = Math.round((base * c.f + (c.tickets ? t.tickets * (b.adults + b.children * 0.5) * 0.9 : 0)) / 5) * 5;
    const id = newId();
    await tx.insert(tourOffer).values({
      id,
      bookingId: b.id,
      providerId: c.id,
      priceMinor: price * 100,
      detail: { tickets: c.tickets, lunch: c.lunch, carYear: c.carYear, langs: c.langs, note: c.note },
      status: 'open',
      validUntil: new Date(now.getTime() + hours * 3600e3),
    });
    await record(tx, 'tour_offer', id, 'tour_offer.sent', `provider:${c.id}`, { bookingId: b.id, priceMinor: price * 100, sample: true });
  }
}

async function newPayment(tx: Tx, b: { id: string; customerId: string; currency: string }, amountMinor: number, key: string) {
  const pid = newId();
  const [p] = await tx.insert(tourPayment).values({ id: pid, bookingId: b.id, gateway: 'sandbox', amountMinor, currency: b.currency, idempotencyKey: key, status: 'pending' }).returning();
  await record(tx, 'tour_payment', pid, 'payment.started', actor(b.customerId), { amountMinor });
  return p!;
}

export async function createTourBooking(db: Db, userId: string, input: BookingIn, idemKey: string, now = new Date()) {
  const c = checkInput(input, now);
  const key = `${userId}:tour:${idemKey}`;
  const [same] = await db.select().from(tourPayment).where(eq(tourPayment.idempotencyKey, key));
  if (same) return { ...(await getTourBooking(db, userId, same.bookingId, now)), payment: same };
  const payMinutes = await getSetting<number>(db, 'tour.pay_minutes');
  const answerHours = await getSetting<number>(db, 'tour.answer_hours');
  return db.transaction(async (tx) => {
    const id = newId();
    const common = {
      id,
      ref: newRef('TB'),
      customerId: userId,
      tourId: c.t.id,
      city: tourCity(c.t),
      currency: currencyOf(tourCity(c.t)),
      mode: input.mode,
      day: input.day,
      startAt: c.start,
      adults: input.adults,
      children: input.children,
      car: c.car,
      lang: input.mode === 'group' ? 'English' : input.lang,
      bags: input.bags.none ? { none: true } : c.bags,
      place: input.mode === 'private' ? input.place! : null,
      note: clean(input.note),
      guestName: input.name,
      guestEmail: input.email.toLowerCase(),
      freeCancelUntil: freeCancelUntil(c.t, input.day, c.start),
    };
    if (input.mode === 'group') {
      // Seats are counted under a lock, so two people cannot take the last seat.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`tour:${c.t.id}:${input.day}`}))`);
      const left = c.t.group!.max - (await groupTaken(tx, c.t, input.day, now));
      if (left < c.people) throw new ApiError(409, 'not_enough_seats', left > 0 ? `Only ${left} seats are left on ${input.day}. Choose another day.` : `The group on ${input.day} is full.`, { left: Math.max(0, left) });
      const total = groupPrice(c.t, input.adults, input.children);
      if (input.expectedTotal !== undefined && Math.round(input.expectedTotal * 100) !== total * 100)
        throw new ApiError(409, 'price_changed', `The price is now ${total} ${currencyOf(tourCity(c.t))}.`, { total });
      const [b] = await tx
        .insert(tourBooking)
        .values({ ...common, status: 'awaiting_payment', totalMinor: total * 100, dueAt: new Date(now.getTime() + payMinutes * 60_000) })
        .returning();
      await record(tx, 'tour_booking', id, 'tour.booked_group', actor(userId), { tour: c.t.id, day: input.day, people: c.people, totalMinor: total * 100 });
      const p = await newPayment(tx, b!, total * 100, key);
      return { booking: bookingView(b!, [], new Map(), now), id, payment: p };
    }
    // A traveller keeps at most a few open private requests at once (the same lock keeps two at once from passing).
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`tour-asks:${userId}`}))`);
    const [open] = await tx
      .select({ n: sql<number>`count(*)` })
      .from(tourBooking)
      .where(and(eq(tourBooking.customerId, userId), eq(tourBooking.status, 'asking'), sql`${tourBooking.day} > ${bakuToday(now)}`));
    if (Number(open?.n ?? 0) >= OPEN_PRIVATE_MAX) throw new ApiError(429, 'too_many_requests', `You have ${OPEN_PRIVATE_MAX} tour requests open. Choose or take one back first.`);
    const [b] = await tx
      .insert(tourBooking)
      .values({ ...common, status: 'asking', answerBy: new Date(now.getTime() + answerHours * 3600e3) })
      .returning();
    await record(tx, 'tour_booking', id, 'tour.asked', actor(userId), { tour: c.t.id, day: input.day, people: c.people, car: c.car, bagPoints: c.points });
    await sampleOffers(tx, b!, c.t, now);
    return { booking: null, id, payment: null };
  }).then(async (r) => {
    if (r.booking) return r;
    await quietly(() => tellTourCompanies(db, c.t.name, input.day, c.people));
    return { ...(await getTourBooking(db, userId, r.id!, now)), payment: null };
  });
}

/* ---------- emails (ADR 0030) ---------- */

/** An email is sent after the change is saved: a failure is logged and never fails or undoes the change. */
export async function quietly(send: () => Promise<unknown>) {
  try {
    await send();
  } catch (e) {
    console.error(`[email] tour notice not sent: ${e instanceof Error ? e.message : 'unknown error'}`);
  }
}

/** The owners and office staff of a company, or of every real company of a service. Never a sample company's. */
export async function teamEmails(db: Db, providerId?: string, service: 'tour' | 'transfer' = 'tour') {
  const rows = await db
    .select({ email: partnerMember.email })
    .from(partnerMember)
    .innerJoin(provider, eq(provider.id, partnerMember.providerId))
    .where(
      and(
        isNull(partnerMember.removedAt),
        inArray(partnerMember.role, ['owner', 'staff']),
        eq(provider.service, service),
        eq(provider.sample, false),
        providerId ? eq(provider.id, providerId) : undefined,
      ),
    );
  return [...new Set(rows.map((r) => r.email))];
}

/** A new private request: real tour companies hear of it (no name, no contact: the panel shows the rest). */
async function tellTourCompanies(db: Db, tour: string, day: string, people: number) {
  for (const email of await wantRequestMail(db, await teamEmails(db)))
    await sendNotice(email, `A new tour request: ${tour}`, `A traveller asks for a private ${tour} tour on ${day} for ${people} ${people === 1 ? 'person' : 'people'}. Send your price in the partner panel at ${SITE_URL}/partner.`);
}

/** The traveller's own signed-in address, checked by a code. A typed guest email is never written to (ADR 0027). */
export async function travellerEmail(db: Db, userId: string) {
  const [u] = await db.select({ email: user.email, verified: user.emailVerified, anon: user.isAnonymous }).from(user).where(and(eq(user.id, userId), isNull(user.deletedAt)));
  return u?.verified && !u.anon && u.email ? u.email : null;
}

/** Once paid: the traveller gets the booking, the company gets the day. */
async function tellPaid(db: Db, b: typeof tourBooking.$inferSelect) {
  const t = tourById(b.tourId);
  const name = t?.name ?? b.tourId;
  const people = b.adults + b.children;
  const to = await travellerEmail(db, b.customerId);
  if (to)
    await sendNotice(
      to,
      `Your ${name} tour is booked: ${b.ref}`,
      `${name} on ${b.day}, start ${b.startAt}, ${people} ${people === 1 ? 'person' : 'people'}. ${
        b.mode === 'group' ? `Meet at ${GROUP_START_PLACE}.` : 'The car comes to the place you gave.'
      } Free to cancel until ${b.freeCancelUntil.toISOString().slice(0, 16).replace('T', ' ')} UTC. See it in your account under My trips.`,
    );
  if (b.providerId)
    for (const email of await teamEmails(db, b.providerId))
      await sendNotice(email, `Tour booked: ${b.ref}`, `${name} on ${b.day} at ${b.startAt}, ${people} ${people === 1 ? 'person' : 'people'}, is paid. The name and pick-up place are in the partner panel at ${SITE_URL}/partner.`);
}

async function names(db: Db, ids: string[]) {
  const m = new Map<string, { name: string; rating: number | null; reviews: number; sample: boolean }>();
  if (!ids.length) return m;
  for (const p of await db.select().from(provider).where(inArray(provider.id, [...new Set(ids)]))) m.set(p.id, { name: p.name, rating: p.rating, reviews: p.reviews, sample: p.sample });
  return m;
}

/** An unpaid booking ends when its time to pay runs out; its seats go back. A private one goes back to its offers. */
async function refresh(db: Db, b: typeof tourBooking.$inferSelect, now: Date) {
  if (b.status !== 'awaiting_payment' || !b.dueAt || b.dueAt > now) return b;
  return db.transaction(async (tx) => {
    const [locked] = await tx.select().from(tourBooking).where(eq(tourBooking.id, b.id)).for('update');
    if (!locked || locked.status !== 'awaiting_payment' || !locked.dueAt || locked.dueAt > now) return locked ?? b;
    const back = locked.mode === 'private';
    const [nb] = await tx
      .update(tourBooking)
      .set(back ? { status: 'asking', totalMinor: null, dueAt: null, offerId: null, providerId: null } : { status: 'expired' })
      .where(and(eq(tourBooking.id, b.id), eq(tourBooking.status, 'awaiting_payment')))
      .returning();
    await record(tx, 'tour_booking', b.id, back ? 'tour.choice_lapsed' : 'tour.expired', 'system');
    if (back && locked.offerId) await tx.update(tourOffer).set({ status: 'open' }).where(and(eq(tourOffer.id, locked.offerId), eq(tourOffer.status, 'taken')));
    for (const p of await tx.select().from(tourPayment).where(and(eq(tourPayment.bookingId, b.id), eq(tourPayment.status, 'pending')))) {
      await tx.update(tourPayment).set({ status: 'voided' }).where(eq(tourPayment.id, p.id));
      await record(tx, 'tour_payment', p.id, 'payment.voided', 'system', { reason: 'expired' });
    }
    return nb!;
  });
}

async function own(db: Db, userId: string, id: string, now: Date) {
  const [b] = await db
    .select()
    .from(tourBooking)
    .where(and(eq(tourBooking.id, id), eq(tourBooking.customerId, userId)));
  if (!b) throw notFound('booking');
  return refresh(db, b, now);
}

export async function getTourBooking(db: Db, userId: string, id: string, now = new Date()) {
  const b = await own(db, userId, id, now);
  const offers = b.mode === 'private' ? await db.select().from(tourOffer).where(eq(tourOffer.bookingId, b.id)).orderBy(tourOffer.priceMinor) : [];
  return { booking: bookingView(b, offers, await names(db, [...offers.map((o) => o.providerId), ...(b.providerId ? [b.providerId] : [])]), now) };
}

export async function listTourBookings(db: Db, userId: string, now = new Date()) {
  const rows = await db.select().from(tourBooking).where(eq(tourBooking.customerId, userId)).orderBy(desc(tourBooking.createdAt)).limit(100);
  const out = [];
  for (const r of rows) out.push(bookingView(await refresh(db, r, now), [], await names(db, r.providerId ? [r.providerId] : []), now));
  return { bookings: out };
}

/** The traveller chooses a company's offer: the price is fixed and the payment page opens. */
export async function chooseTourOffer(db: Db, userId: string, bookingId: string, offerId: string, idemKey: string, now = new Date()) {
  const key = `${userId}:tour:${idemKey}`;
  const [same] = await db.select().from(tourPayment).where(eq(tourPayment.idempotencyKey, key));
  if (same) {
    if (same.bookingId !== bookingId) throw new ApiError(409, 'idempotency_key_reused', 'This Idempotency-Key was used for another booking.');
    return { ...(await getTourBooking(db, userId, bookingId, now)), payment: same };
  }
  await own(db, userId, bookingId, now); // 404 for anyone else; a lapsed choice goes back to asking
  const payMinutes = await getSetting<number>(db, 'tour.pay_minutes');
  const r = await db.transaction(async (tx) => {
    const [b] = await tx
      .select()
      .from(tourBooking)
      .where(and(eq(tourBooking.id, bookingId), eq(tourBooking.customerId, userId)))
      .for('update');
    if (!b) throw notFound('booking');
    if (b.status !== 'asking') throw new ApiError(409, 'not_asking', `This tour is ${b.status}: there is nothing to choose.`);
    if (b.day <= bakuToday(now)) throw new ApiError(409, 'too_late', 'The day of this tour has come: it cannot be booked any more.');
    const [o] = await tx
      .select()
      .from(tourOffer)
      .where(and(eq(tourOffer.id, offerId), eq(tourOffer.bookingId, b.id)))
      .for('update');
    if (!o) throw notFound('offer');
    if (o.status !== 'open' || o.validUntil <= now) throw new ApiError(409, 'offer_ended', 'This offer is no longer open. Choose another one.');
    await tx.update(tourOffer).set({ status: 'taken' }).where(eq(tourOffer.id, o.id));
    const [nb] = await tx
      .update(tourBooking)
      .set({ status: 'awaiting_payment', totalMinor: o.priceMinor, offerId: o.id, providerId: o.providerId, dueAt: new Date(now.getTime() + payMinutes * 60_000) })
      .where(eq(tourBooking.id, b.id))
      .returning();
    await record(tx, 'tour_booking', b.id, 'tour.offer_chosen', actor(userId), { offerId: o.id, providerId: o.providerId, totalMinor: o.priceMinor });
    const p = await newPayment(tx, nb!, o.priceMinor, key);
    return { b: nb!, p };
  });
  return { ...(await getTourBooking(db, userId, r.b.id, now)), payment: r.p };
}

/* ---------- payment ---------- */

export async function getTourPaymentForCheckout(db: Db, paymentId: string) {
  const [row] = await db
    .select({ p: tourPayment, b: tourBooking })
    .from(tourPayment)
    .innerJoin(tourBooking, eq(tourPayment.bookingId, tourBooking.id))
    .where(eq(tourPayment.id, paymentId));
  return row ?? null;
}

export async function settleTourPayment(db: Db, paymentId: string, outcome: 'succeeded' | 'failed', now = new Date()) {
  let paid: typeof tourBooking.$inferSelect | null = null;
  const out = await db.transaction(async (tx) => {
    const [p0] = await tx.select().from(tourPayment).where(eq(tourPayment.id, paymentId));
    if (!p0) throw notFound('payment');
    // The booking row is locked first, the same order as cancelling, so the two cannot cross.
    const [b] = await tx.select().from(tourBooking).where(eq(tourBooking.id, p0.bookingId)).for('update');
    const [p] = await tx.select().from(tourPayment).where(eq(tourPayment.id, paymentId)).for('update');
    if (!b || !p) return p ?? p0;
    const refund = async (reason: string, from: string) => {
      const [np] = await tx
        .update(tourPayment)
        .set({ status: 'refunded', refundedMinor: p.amountMinor })
        .where(and(eq(tourPayment.id, p.id), eq(tourPayment.status, from)))
        .returning();
      await record(tx, 'tour_payment', p.id, 'payment.refunded', 'system', { reason, amountMinor: p.amountMinor });
      return np!;
    };
    if (p.status === 'voided' && outcome === 'succeeded') return refund('paid_after_booking_ended', 'voided');
    if (p.status !== 'pending') return p; // repeated notice: same answer
    if (outcome === 'failed') {
      const [np] = await tx.update(tourPayment).set({ status: 'failed' }).where(and(eq(tourPayment.id, p.id), eq(tourPayment.status, 'pending'))).returning();
      await record(tx, 'tour_payment', p.id, 'payment.failed', `gateway:${p.gateway}`);
      return np!;
    }
    if (b.status !== 'awaiting_payment' || !b.dueAt || b.dueAt <= now) return refund('too_late', 'pending');
    const [np] = await tx.update(tourPayment).set({ status: 'captured' }).where(and(eq(tourPayment.id, p.id), eq(tourPayment.status, 'pending'))).returning();
    await record(tx, 'tour_payment', p.id, 'payment.captured', `gateway:${p.gateway}`, { amountMinor: p.amountMinor });
    await tx.update(tourBooking).set({ status: 'paid' }).where(and(eq(tourBooking.id, b.id), eq(tourBooking.status, 'awaiting_payment')));
    await record(tx, 'tour_booking', b.id, 'tour.paid', 'system', { paymentId: p.id });
    paid = b;
    if (b.mode === 'private' && b.offerId) {
      // The other companies' offers are closed: the traveller chose.
      await tx
        .update(tourOffer)
        .set({ status: 'not_taken' })
        .where(and(eq(tourOffer.bookingId, b.id), eq(tourOffer.status, 'open')));
    }
    return np!;
  });
  // Emails go after the change is saved; a failed email never undoes the payment.
  if (paid) await quietly(() => tellPaid(db, paid!));
  return out;
}

/* ---------- cancelling ---------- */

/**
 * The traveller cancels. Asking: the request is taken back. Not paid yet: nothing to pay back. Paid: all the money
 * goes back until the free time ends (24 hours before a day tour, 3 days before one with a night); after it the tour can
 * still be cancelled, with nothing back. Once it has started it cannot be cancelled.
 */
export async function cancelTourBooking(db: Db, userId: string, id: string, now = new Date()) {
  await own(db, userId, id, now);
  return db.transaction(async (tx) => {
    const [b] = await tx
      .select()
      .from(tourBooking)
      .where(and(eq(tourBooking.id, id), eq(tourBooking.customerId, userId)))
      .for('update');
    if (!b) throw notFound('booking');
    if (['cancelled', 'withdrawn', 'expired'].includes(b.status)) return { booking: bookingView(b, [], new Map(), now), refund: 0 };
    if (startMoment(b.day, b.startAt) <= now) throw new ApiError(409, 'tour_started', 'This tour has started: it cannot be cancelled now.');
    const next = b.status === 'asking' ? 'withdrawn' : 'cancelled';
    const [nb] = await tx
      .update(tourBooking)
      .set({ status: next })
      .where(and(eq(tourBooking.id, b.id), eq(tourBooking.status, b.status)))
      .returning();
    await tx
      .update(tourOffer)
      .set({ status: 'not_taken' })
      .where(and(eq(tourOffer.bookingId, b.id), inArray(tourOffer.status, ['open', 'taken'])));
    const free = now < b.freeCancelUntil;
    let refund = 0;
    for (const p of await tx
      .select()
      .from(tourPayment)
      .where(and(eq(tourPayment.bookingId, b.id), inArray(tourPayment.status, ['pending', 'captured'])))
      .for('update')) {
      if (p.status === 'captured') {
        if (!free) continue; // kept: too late for a free cancellation
        refund += p.amountMinor;
        await tx.update(tourPayment).set({ status: 'refunded', refundedMinor: p.amountMinor }).where(eq(tourPayment.id, p.id));
        await record(tx, 'tour_payment', p.id, 'payment.refunded', 'system', { amountMinor: p.amountMinor, reason: 'cancelled_in_time' });
      } else {
        await tx.update(tourPayment).set({ status: 'voided' }).where(eq(tourPayment.id, p.id));
        await record(tx, 'tour_payment', p.id, 'payment.voided', 'system', { reason: 'cancelled' });
      }
    }
    await record(tx, 'tour_booking', b.id, next === 'withdrawn' ? 'tour.withdrawn' : 'tour.cancelled', actor(userId), { refundMinor: refund, free: b.status === 'paid' ? free : null });
    return { booking: bookingView(nb!, [], new Map(), now), refund: refund / 100 };
  });
}
