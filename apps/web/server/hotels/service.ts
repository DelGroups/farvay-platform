import { currencyOf, DEFAULT_CITY } from '@/lib/destinations';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import {
  AREAS,
  HOTELS,
  addDays,
  bakuToday,
  fits,
  hotelById,
  lastFreeDay,
  nightsOf,
  rates,
  roomsOf,
  type Hotel,
  type Rate,
  type Room,
  hotelCity,
} from '@/lib/hotels';
import type { Db } from '../db';
import { hotelBooking, hotelPayment, priceOffer, priceRequest, provider } from '../db/schema';
import { SAMPLE_PRICE_ANSWERS } from '../db/seed';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId, newRef } from '../ids';
import { getSetting } from '../settings';
import { airportCar, bookHotelRide, cancelHotelRide, carFreeUntil, FLIGHT, rideUnderWay } from '../transfers/hotel-ride';
import { LuggageInput } from '../transfers/service';
import { cleanWants, describeWants, hotelFits, rateFits, roomFits, Wants } from './wants';

/*
 * Hotels, by the approved hotel rules (Booking.com's rules, Del 2026-12-25):
 * - hotels do not keep rooms for Ride2Room. A hotel with live availability confirms at once;
 *   the others answer within 30 minutes, and until then the amount is only held on the card.
 * - pay at the hotel: only where the hotel offers it, for rooms with free cancellation. Nothing is taken
 *   online, the card is only checked. Cancelling after the free day, or not coming, costs the first night.
 * - "ask for a better price": the same search to some hotels; a lower price is held for 24 hours and confirmed at once.
 */

/** The hotels whose own company has joined Ride2Room (ADR 0014): they answer in their panel, nothing answers for them. */
export async function hotelCompanies(db: Db, hotelIds: string[]) {
  if (!hotelIds.length) return new Set<string>();
  const rows = await db
    .select({ listing: provider.listing })
    .from(provider)
    .where(and(eq(provider.service, 'hotel'), inArray(provider.listing, hotelIds)));
  return new Set(rows.map((r) => r.listing!));
}

/* ---------- Stay ---------- */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A date like 2027-03-12');
export const Stay = z
  .object({
    checkIn: day,
    checkOut: day,
    adults: z.coerce.number().int().min(1).max(16).default(2),
    childAges: z.array(z.coerce.number().int().min(0).max(17)).max(12).default([]),
    rooms: z.coerce.number().int().min(1).max(8).default(1),
  })
  .superRefine((s, ctx) => {
    const n = nightsOf(s.checkIn, s.checkOut);
    if (s.checkIn < bakuToday()) ctx.addIssue({ code: 'custom', path: ['checkIn'], message: 'Check-in is in the past.' });
    if (!(n >= 1)) ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Check-out must be after check-in.' });
    if (n > 30) ctx.addIssue({ code: 'custom', path: ['checkOut'], message: '30 nights is the longest stay.' });
    if (s.rooms > s.adults) ctx.addIssue({ code: 'custom', path: ['rooms'], message: 'Each room needs an adult.' });
  });
export type Stay = z.infer<typeof Stay>;

/** Child ages in one order, so the same children match whatever order they were typed in. */
const ages = (list: number[] | null | undefined) => JSON.stringify([...(list ?? [])].sort((x, y) => x - y));

/** Reads a stay from an address: ?checkIn=2027-03-12&checkOut=2027-03-15&adults=2&children=8,5&rooms=1 */
export function stayFromQuery(q: URLSearchParams): Stay {
  const today = bakuToday();
  const checkIn = q.get('checkIn') ?? addDays(today, 14);
  return Stay.parse({
    checkIn,
    checkOut: q.get('checkOut') ?? addDays(checkIn, 3),
    adults: q.get('adults') ?? undefined,
    childAges: q.get('children') ? q.get('children')!.split(',').filter(Boolean) : [],
    rooms: q.get('rooms') ?? undefined,
  });
}

const people = (s: Stay) => s.adults + s.childAges.length;
const nights = (s: Stay) => nightsOf(s.checkIn, s.checkOut);

/* ---------- Prices (public) ---------- */

type Quote = { room: Room; rate: Rate; total: number };

function quotes(h: Hotel, s: Stay, now = new Date()): Quote[] {
  return roomsOf(h)
    .filter((r) => fits(r, people(s), s.rooms))
    .flatMap((r) => rates(h, r, s.checkIn, now).map((rate) => ({ room: r, rate, total: rate.perNight * nights(s) * s.rooms })));
}

const cheapest = (q: Quote[]) => q.reduce<Quote | null>((b, x) => (!b || x.total < b.total ? x : b), null);

function rateView(h: Hotel, q: Quote, s: Stay, now = new Date()) {
  return {
    room: q.room.id,
    rate: q.rate.kind,
    breakfast: q.rate.breakfast,
    freeCancellationUntil: q.rate.freeCancellation ? lastFreeDay(s.checkIn, now) : null,
    payAtHotel: Boolean(h.payAtHotel && q.rate.freeCancellation),
    perNight: q.rate.perNight,
    total: q.total,
    currency: currencyOf(hotelCity(h)),
  };
}

function hotelSummary(h: Hotel, s: Stay) {
  const best = cheapest(quotes(h, s));
  return {
    id: h.id,
    name: h.name,
    area: { id: h.area, name: AREAS.find((a) => a.id === h.area)?.name },
    stars: h.stars,
    score: h.score,
    reviews: h.reviews,
    confirmation: h.confirmsAtOnce ? 'at_once' : 'within_30_minutes',
    payAtHotel: h.payAtHotel,
    from: best ? { total: best.total, perNight: best.rate.perNight, room: best.room.id, rate: best.rate.kind, currency: currencyOf(hotelCity(h)) } : null,
    page: `/baku/hotels#hotel-${h.id}`,
    sample: true,
  };
}

export function searchHotels(s: Stay, area?: string | null) {
  if (area && !AREAS.some((a) => a.id === area)) throw new ApiError(404, 'area_not_found', `Areas: ${AREAS.map((a) => a.id).join(', ')}.`);
  const list = HOTELS.filter((h) => !area || h.area === area)
    .map((h) => hotelSummary(h, s))
    .filter((h) => h.from)
    .sort((a, b) => a.from!.total - b.from!.total);
  return { stay: { ...s, nights: nights(s) }, hotels: list, areas: AREAS.map((a) => ({ id: a.id, name: a.name })) };
}

export function hotelDetail(id: string, s: Stay) {
  const h = hotelById(id);
  if (!h) throw notFound('hotel');
  return {
    ...hotelSummary(h, s),
    facilities: h.facilities,
    rooms: roomsOf(h).map((r) => ({
      id: r.id,
      name: r.name,
      people: r.people,
      sizeM2: r.sizeM2,
      beds: r.beds,
      fits: fits(r, people(s), s.rooms),
      rates: fits(r, people(s), s.rooms) ? quotes(h, s).filter((q) => q.room.id === r.id).map((q) => rateView(h, q, s)) : [],
    })),
    rules: {
      checkIn: 'from 14:00',
      checkOut: 'until 12:00',
      damageDeposit: h.stars === 5 ? '100 AZN on arrival, returned when you leave' : null,
      taxes: 'included',
    },
    stay: { ...s, nights: nights(s) },
  };
}

/* ---------- Booking ---------- */

export const BookingInput = z
  .object({
    hotelId: z.string().min(1).max(40),
    room: z.string().min(1).max(40),
    rate: z.enum(['low', 'flex']),
    stay: Stay,
    payAtHotel: z.boolean().default(false),
    /** A lower price from "ask for a better price". */
    priceOfferId: z.string().min(1).max(60).optional(),
    /** The total the traveller saw. If the price changed, nothing is booked. */
    expectedTotal: z.number().optional(),
    guestName: z.string().trim().min(2).max(80),
    guestPhone: z
      .string()
      .trim()
      .regex(/^\+[0-9 ]{7,18}$/, 'Phone with country code, e.g. +44 7700 900123')
      .optional(),
    /** Where the voucher goes. */
    guestEmail: z.email().max(200).optional(),
    /** A car from Baku airport on the arrival day, at the fixed price (ADR 0015). The driver follows this flight. */
    airportCar: z
      .object({
        flight: z.string().trim().regex(FLIGHT, 'A flight number like J2 8 or TK 334'),
        /** Every bag by size, in full (Del's luggage rule): the driver sees it, and it must fit the car. */
        luggage: LuggageInput,
      })
      .strict()
      .optional(),
  })
  .strict();

const actor = (userId: string) => `user:${userId}`;

export function bookingView(b: typeof hotelBooking.$inferSelect) {
  const h = hotelById(b.hotelId);
  const room = h && roomsOf(h).find((r) => r.id === b.roomId);
  return {
    id: b.id,
    ref: b.ref,
    status: b.status,
    hotel: { id: b.hotelId, name: h?.name ?? b.hotelId },
    room: { id: b.roomId, name: room?.name ?? b.roomId },
    rate: b.rate,
    breakfast: b.breakfast,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    adults: b.adults,
    childAges: b.childAges,
    rooms: b.rooms,
    total: b.totalMinor / 100,
    currency: b.currency,
    payAtHotel: b.payAtHotel,
    toPayAtHotel: b.payAtHotel ? b.totalMinor / 100 : 0,
    airportCar: b.car ? { car: b.car, total: b.carMinor / 100, flight: b.flight, luggage: b.luggage, rideBookingId: b.rideBookingId } : null,
    freeCancellationUntil: b.freeCancelUntil,
    guestName: b.guestName,
    dueAt: ['awaiting_payment', 'waiting_hotel'].includes(b.status) ? b.dueAt.toISOString() : null,
    links: { self: `/api/v1/hotels/bookings/${b.id}`, cancel: `/api/v1/hotels/bookings/${b.id}/cancel` },
  };
}

export async function createBooking(db: Db, userId: string, input: z.infer<typeof BookingInput>, idemKey: string, now = new Date()) {
  const h = hotelById(input.hotelId);
  if (!h) throw notFound('hotel');
  const s = input.stay;
  const q = quotes(h, s, now).find((x) => x.room.id === input.room && x.rate.kind === input.rate);
  if (!q) throw new ApiError(422, 'room_not_available', 'This room does not fit these guests, or the rate does not exist.');

  let total = q.total,
    rate: string = q.rate.kind;
  if (input.priceOfferId) {
    const [row] = await db
      .select({ o: priceOffer, r: priceRequest })
      .from(priceOffer)
      .innerJoin(priceRequest, eq(priceOffer.requestId, priceRequest.id))
      .where(and(eq(priceOffer.id, input.priceOfferId), eq(priceRequest.customerId, userId)));
    if (!row || row.o.answerAt > now || row.o.totalMinor === null) throw notFound('price_offer');
    const { o, r } = row;
    if (o.expiresAt <= now) throw new ApiError(409, 'offer_expired', 'This lower price has expired.');
    if (o.status !== 'open') throw new ApiError(409, 'offer_taken', 'This lower price was already used.');
    if (
      o.hotelId !== h.id ||
      o.roomId !== q.room.id ||
      o.rate !== q.rate.kind ||
      r.checkIn !== s.checkIn ||
      r.checkOut !== s.checkOut ||
      // The price was given for these guests: other guests or rooms would get it for a different stay.
      r.adults !== s.adults ||
      r.rooms !== s.rooms ||
      ages(r.childAges) !== ages(s.childAges)
    )
      throw new ApiError(422, 'offer_does_not_match', 'The lower price is for the room, dates and guests it was asked for.');
    total = o.totalMinor! / 100;
    rate = 'offer';
  }
  if (input.expectedTotal !== undefined && input.expectedTotal !== total)
    throw new ApiError(409, 'price_changed', `The price is now ${total} AZN.`, { total });
  if (input.payAtHotel && !(h.payAtHotel && q.rate.freeCancellation))
    throw new ApiError(422, 'pay_at_hotel_not_offered', 'Pay at the hotel is only for hotels that offer it, on rooms with free cancellation.');

  // A lower price is always confirmed at once (the hotel offered it for these dates).
  const atOnce = h.confirmsAtOnce || rate === 'offer';
  const payMinutes = await getSetting<number>(db, 'hotel.pay_minutes');
  const totalMinor = Math.round(total * 100);
  // The airport car with a stay comes from the launch city's companies, priced in its currency (ADR 0015, 0053).
  if (input.airportCar && hotelCity(h) !== DEFAULT_CITY) throw new ApiError(422, 'car_not_here', 'The airport car with a stay is not offered in this city yet.');
  const car = input.airportCar ? await airportCar(db, s.adults + s.childAges.length, input.airportCar.luggage) : null;
  // Online: the room (unless paid at the hotel) and the car. Nothing online: the card is only checked.
  const online = (input.payAtHotel ? 0 : totalMinor) + (car?.minor ?? 0);
  const kind = online === 0 ? 'card_check' : atOnce ? 'charge' : 'hold';

  return db.transaction(async (tx) => {
    const id = newId();
    // The hotel's own company, if it has joined: it is the seller of this stay (ADR 0050).
    const [seller] = await tx.select({ id: provider.id }).from(provider).where(and(eq(provider.service, 'hotel'), eq(provider.listing, h.id)));
    const [b] = await tx
      .insert(hotelBooking)
      .values({
        id,
        ref: newRef('RH'),
        customerId: userId,
        hotelId: h.id,
        providerId: seller?.id ?? null,
        roomId: q.room.id,
        rate,
        priceOfferId: input.priceOfferId,
        checkIn: s.checkIn,
        checkOut: s.checkOut,
        adults: s.adults,
        childAges: s.childAges,
        rooms: s.rooms,
        breakfast: q.rate.breakfast,
        totalMinor,
        firstNightMinor: Math.round(totalMinor / nights(s)),
        city: hotelCity(h),
        currency: currencyOf(hotelCity(h)),
        payAtHotel: input.payAtHotel,
        freeCancelUntil: q.rate.freeCancellation ? lastFreeDay(s.checkIn, now) : null,
        guestName: input.guestName,
        guestPhone: input.guestPhone,
        guestEmail: input.guestEmail,
        car: car?.car ?? null,
        carMinor: car?.minor ?? 0,
        flight: input.airportCar ? input.airportCar.flight.toUpperCase().replace(/\s+/g, '') : null,
        luggage: input.airportCar?.luggage ?? null,
        status: 'awaiting_payment',
        dueAt: new Date(now.getTime() + payMinutes * 60_000),
      })
      .returning();
    await record(tx, 'hotel_booking', id, 'booking.created', actor(userId), { hotelId: h.id, totalMinor, carMinor: car?.minor ?? 0, currency: currencyOf(hotelCity(h)), kind });
    if (input.priceOfferId) await tx.update(priceOffer).set({ status: 'taken' }).where(eq(priceOffer.id, input.priceOfferId));
    const pid = newId();
    const [p] = await tx
      .insert(hotelPayment)
      .values({
        id: pid,
        bookingId: id,
        kind,
        gateway: 'sandbox',
        amountMinor: online,
        currency: currencyOf(hotelCity(h)),
        idempotencyKey: `${userId}:hotel:${idemKey}`,
        status: 'pending',
      })
      .returning();
    await record(tx, 'hotel_payment', pid, 'payment.started', actor(userId), { kind, amountMinor: p!.amountMinor });
    return { booking: b!, payment: p! };
  });
}

/** Ends what has run out: an unpaid booking after the time to pay, a hold the hotel did not answer in 30 minutes. */
async function refresh(db: Db, b: typeof hotelBooking.$inferSelect, now = new Date()) {
  if (b.dueAt > now || !['awaiting_payment', 'waiting_hotel'].includes(b.status)) return b;
  const next = b.status === 'awaiting_payment' ? 'expired' : 'declined';
  return db.transaction(async (tx) => {
    await tx.select({ id: hotelBooking.id }).from(hotelBooking).where(eq(hotelBooking.id, b.id)).for('update');
    const [nb] = await tx
      .update(hotelBooking)
      .set({ status: next })
      .where(and(eq(hotelBooking.id, b.id), eq(hotelBooking.status, b.status)))
      .returning();
    if (!nb) return (await tx.select().from(hotelBooking).where(eq(hotelBooking.id, b.id)))[0]!;
    await record(tx, 'hotel_booking', b.id, next === 'expired' ? 'booking.expired' : 'booking.hotel_did_not_answer', 'system');
    await voidOpenPayments(tx as unknown as Db, b.id);
    return nb;
  });
}

async function voidOpenPayments(db: Db, bookingId: string) {
  const open = await db
    .select()
    .from(hotelPayment)
    .where(and(eq(hotelPayment.bookingId, bookingId), inArray(hotelPayment.status, ['pending', 'authorized', 'verified'])));
  for (const p of open) {
    await db.update(hotelPayment).set({ status: 'voided' }).where(eq(hotelPayment.id, p.id));
    await record(db, 'hotel_payment', p.id, 'payment.voided', 'system', { amountMinor: p.amountMinor });
  }
}

async function ownBooking(db: Db, userId: string, id: string) {
  const [b] = await db
    .select()
    .from(hotelBooking)
    .where(and(eq(hotelBooking.id, id), eq(hotelBooking.customerId, userId)));
  if (!b) throw notFound('booking');
  return refresh(db, b);
}

export async function getBooking(db: Db, userId: string, id: string) {
  const b = await ownBooking(db, userId, id);
  return { booking: b, alternatives: b.status === 'declined' ? alternatives(b) : undefined };
}

export async function listBookings(db: Db, userId: string) {
  const rows = await db.select().from(hotelBooking).where(eq(hotelBooking.customerId, userId)).orderBy(desc(hotelBooking.createdAt));
  return Promise.all(rows.map((b) => refresh(db, b)));
}

/** When a hotel says no: hotels in the same area, same stars or more, that confirm at once, nearest in price. */
export function alternatives(b: typeof hotelBooking.$inferSelect) {
  const h = hotelById(b.hotelId)!;
  const s: Stay = { checkIn: b.checkIn, checkOut: b.checkOut, adults: b.adults, childAges: b.childAges, rooms: b.rooms };
  return HOTELS.filter((x) => x.id !== h.id && x.stars >= h.stars && x.confirmsAtOnce)
    .map((x) => hotelSummary(x, s))
    .filter((x) => x.from)
    .sort((a, c) => Number(c.area.id === h.area) - Number(a.area.id === h.area) || Math.abs(a.from!.total - b.totalMinor / 100) - Math.abs(c.from!.total - b.totalMinor / 100))
    .slice(0, 3);
}

/* ---------- Paying (sandbox gateway page) ---------- */

export async function getHotelPaymentForCheckout(db: Db, paymentId: string) {
  const [row] = await db
    .select({ p: hotelPayment, b: hotelBooking })
    .from(hotelPayment)
    .innerJoin(hotelBooking, eq(hotelPayment.bookingId, hotelBooking.id))
    .where(eq(hotelPayment.id, paymentId));
  return row ?? null;
}

/** What the gateway says after the traveller's card step. */
export async function settleHotelPayment(db: Db, paymentId: string, outcome: 'succeeded' | 'failed', now = new Date()) {
  const answerMinutes = await getSetting<number>(db, 'hotel.answer_minutes');
  return db.transaction(async (tx) => {
    const [p0] = await tx.select().from(hotelPayment).where(eq(hotelPayment.id, paymentId));
    if (!p0) throw notFound('payment');
    // The booking row is locked first, as cancelling and the hotel's answer do, so they cannot cross.
    const [b] = await tx.select().from(hotelBooking).where(eq(hotelBooking.id, p0.bookingId)).for('update');
    const [p] = await tx.select().from(hotelPayment).where(eq(hotelPayment.id, paymentId)).for('update');
    if (!p || !b) return p ?? p0;
    if (p.status === 'voided' && outcome === 'succeeded' && p.kind === 'charge') {
      // The booking ended meanwhile and the gateway still took the money: it goes straight back.
      const [np] = await tx
        .update(hotelPayment)
        .set({ status: 'refunded', refundedMinor: p.amountMinor })
        .where(and(eq(hotelPayment.id, p.id), eq(hotelPayment.status, 'voided')))
        .returning();
      await record(tx, 'hotel_payment', p.id, 'payment.refunded', 'system', { reason: 'paid_after_booking_ended', amountMinor: p.amountMinor });
      return np!;
    }
    if (p.status !== 'pending') return p; // repeated notice: same answer
    if (outcome === 'failed') {
      const [np] = await tx.update(hotelPayment).set({ status: 'failed' }).where(and(eq(hotelPayment.id, p.id), eq(hotelPayment.status, 'pending'))).returning();
      await record(tx, 'hotel_payment', p.id, 'payment.failed', 'gateway:sandbox');
      return np!;
    }
    if (b.status !== 'awaiting_payment' || b.dueAt <= now) {
      // Too late, or the booking ended meanwhile. Money taken for a charge goes straight back; a hold or a card check is let go.
      if (p.kind === 'charge') {
        const [np] = await tx
          .update(hotelPayment)
          .set({ status: 'refunded', refundedMinor: p.amountMinor })
          .where(and(eq(hotelPayment.id, p.id), eq(hotelPayment.status, 'pending')))
          .returning();
        await record(tx, 'hotel_payment', p.id, 'payment.refunded', 'system', { reason: 'too_late', amountMinor: p.amountMinor });
        return np!;
      }
      const [np] = await tx.update(hotelPayment).set({ status: 'voided' }).where(and(eq(hotelPayment.id, p.id), eq(hotelPayment.status, 'pending'))).returning();
      await record(tx, 'hotel_payment', p.id, 'payment.voided', 'system', { reason: 'too_late' });
      return np!;
    }
    const status = p.kind === 'charge' ? 'captured' : p.kind === 'hold' ? 'authorized' : 'verified';
    const [np] = await tx.update(hotelPayment).set({ status }).where(and(eq(hotelPayment.id, p.id), eq(hotelPayment.status, 'pending'))).returning();
    await record(tx, 'hotel_payment', p.id, `payment.${status}`, 'gateway:sandbox', { amountMinor: p.amountMinor });
    const h = hotelById(b.hotelId)!;
    const atOnce = h.confirmsAtOnce || b.rate === 'offer';
    const next = atOnce ? 'confirmed' : 'waiting_hotel';
    await tx
      .update(hotelBooking)
      .set({ status: next, dueAt: atOnce ? b.dueAt : new Date(now.getTime() + answerMinutes * 60_000) })
      .where(and(eq(hotelBooking.id, b.id), eq(hotelBooking.status, 'awaiting_payment')));
    await record(tx, 'hotel_booking', b.id, atOnce ? 'booking.confirmed' : 'booking.sent_to_hotel', 'system', { paymentId: p.id });
    if (atOnce) await bookHotelRide(tx, b, now);
    return np!;
  });
}

/** The hotel's answer within 30 minutes: from the hotel's own panel (server/partner/hotel.ts), or the sandbox test page. */
export async function hotelAnswer(db: Db, bookingId: string, answer: 'yes' | 'no', by: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(hotelBooking).where(eq(hotelBooking.id, bookingId)).for('update');
    if (!b) throw notFound('booking');
    if (b.status !== 'waiting_hotel' || b.dueAt <= now) throw new ApiError(409, 'not_waiting', `This booking is ${b.status}.`);
    await tx
      .update(hotelBooking)
      .set({ status: answer === 'yes' ? 'confirmed' : 'declined' })
      .where(and(eq(hotelBooking.id, b.id), eq(hotelBooking.status, 'waiting_hotel')));
    await record(tx, 'hotel_booking', b.id, answer === 'yes' ? 'booking.confirmed' : 'booking.declined', by);
    if (answer === 'yes') await bookHotelRide(tx, b, now);
    const pays = await tx
      .select()
      .from(hotelPayment)
      .where(and(eq(hotelPayment.bookingId, b.id), inArray(hotelPayment.status, ['authorized', 'verified'])));
    for (const p of pays) {
      if (answer === 'yes' && p.status === 'authorized') {
        await tx.update(hotelPayment).set({ status: 'captured' }).where(eq(hotelPayment.id, p.id));
        await record(tx, 'hotel_payment', p.id, 'payment.captured', 'system', { amountMinor: p.amountMinor });
      } else if (answer === 'no') {
        await tx.update(hotelPayment).set({ status: 'voided' }).where(eq(hotelPayment.id, p.id));
        await record(tx, 'hotel_payment', p.id, 'payment.voided', 'system', { amountMinor: p.amountMinor });
      }
    }
    return (await tx.select().from(hotelBooking).where(eq(hotelBooking.id, b.id)))[0]!;
  });
}

/* ---------- Cancelling ---------- */

export async function cancelBooking(db: Db, userId: string, id: string, now = new Date()) {
  await ownBooking(db, userId, id); // 404 for anyone else; ends what has run out
  return db.transaction(async (tx) => {
    // Decided under the booking's row lock, so a payment or the hotel's answer arriving now waits and then sees the cancel.
    const [b] = await tx
      .select()
      .from(hotelBooking)
      .where(and(eq(hotelBooking.id, id), eq(hotelBooking.customerId, userId)))
      .for('update');
    if (!b) throw notFound('booking');
    if (b.status === 'cancelled') return { booking: b, refund: 0, charge: 0 };
    if (!['awaiting_payment', 'waiting_hotel', 'confirmed'].includes(b.status))
      throw new ApiError(409, 'cannot_cancel', `A ${b.status} booking cannot be cancelled.`);
    if (b.rideBookingId) await rideUnderWay(tx, b.rideBookingId);
    const free = b.status !== 'confirmed' || (b.freeCancelUntil !== null && bakuToday(now) <= b.freeCancelUntil);
    const [nb] = await tx
      .update(hotelBooking)
      .set({ status: 'cancelled' })
      .where(and(eq(hotelBooking.id, b.id), eq(hotelBooking.status, b.status)))
      .returning();
    let refund = 0,
      charge = 0;
    const pays = await tx
      .select()
      .from(hotelPayment)
      .where(and(eq(hotelPayment.bookingId, b.id), inArray(hotelPayment.status, ['pending', 'authorized', 'verified', 'captured'])))
      .for('update');
    // The airport car: free to cancel until the transfer rule's hours before the arrival day; after that it is kept.
    const carKept = b.status === 'confirmed' && b.carMinor > 0 && now > (await carFreeUntil(tx, b.checkIn)) ? b.carMinor : 0;
    if (b.rideBookingId) await cancelHotelRide(tx, b.rideBookingId, actor(userId));
    for (const p of pays) {
      if (p.status === 'captured') {
        // Paid online: everything back if free; after the free day, a no-refund rate keeps it all, a flexible one keeps the first night.
        const room = p.amountMinor - Math.min(b.carMinor, p.amountMinor);
        const keepRoom = free ? 0 : b.freeCancelUntil === null ? room : Math.min(b.firstNightMinor, room);
        const keep = keepRoom + Math.min(carKept, p.amountMinor - room);
        refund += p.amountMinor - keep;
        const status = keep === 0 ? 'refunded' : keep === p.amountMinor ? 'captured' : 'partly_refunded';
        await tx
          .update(hotelPayment)
          .set({ status, refundedMinor: p.amountMinor - keep })
          .where(eq(hotelPayment.id, p.id));
        if (p.amountMinor - keep > 0) await record(tx, 'hotel_payment', p.id, 'payment.refunded', 'system', { amountMinor: p.amountMinor - keep });
      } else {
        await tx.update(hotelPayment).set({ status: 'voided' }).where(eq(hotelPayment.id, p.id));
        await record(tx, 'hotel_payment', p.id, 'payment.voided', 'system', { amountMinor: p.amountMinor });
      }
    }
    // Pay at the hotel, cancelled late: the first night is charged to the checked card.
    if (!free && b.payAtHotel) charge = b.firstNightMinor;
    await record(tx, 'hotel_booking', b.id, 'booking.cancelled', actor(userId), { free, refundMinor: refund, chargeMinor: charge });
    return { booking: nb!, refund: refund / 100, charge: charge / 100 };
  });
}

/* ---------- Ask for a better price ---------- */

export const PriceRequestInput = z
  .object({
    stay: Stay,
    /** The hotels to ask: one hotel, the hotels of an area, or all. */
    hotelIds: z.array(z.string().min(1).max(40)).min(1).max(20).optional(),
    area: z.string().min(1).max(40).optional(),
    /** Or exactly which room and rate to ask about at each hotel (what the traveller was looking at). */
    items: z
      .array(z.object({ hotelId: z.string().min(1).max(40), room: z.string().min(1).max(40), rate: z.enum(['low', 'flex']) }).strict())
      .min(1)
      .max(20)
      .optional(),
    /**
     * Optional wishes (ADR 0033): star levels, room size, beds, breakfast, free cancellation, sea view, facilities,
     * areas. Without hotelIds or items, the request goes to every hotel that can meet them, each quoting its
     * cheapest room that fits. Hotels see the wishes in their panel.
     */
    wants: Wants.optional(),
  })
  .strict();

export async function createPriceRequest(db: Db, userId: string, input: z.infer<typeof PriceRequestInput>, now = new Date()) {
  const s = input.stay;
  const pick = new Map(input.items?.map((i) => [i.hotelId, i]));
  const wants = cleanWants(input.wants);
  // A hotel asked by name is asked even if it misses a wish; a hotel found by the wishes must meet them all.
  const chosen = HOTELS.filter((h) =>
    input.items ? pick.has(h.id) : input.hotelIds ? input.hotelIds.includes(h.id) : (!input.area || h.area === input.area) && hotelFits(h, wants),
  );
  if (!chosen.length)
    throw new ApiError(422, 'no_hotels', wants ? 'No hotel on Ride2Room meets all of these wishes. Try with fewer.' : 'None of these hotels is on Ride2Room.');
  const bestFor = (h: Hotel) => {
    const all = quotes(h, s, now);
    const want = pick.get(h.id);
    if (want) return all.find((x) => x.room.id === want.room && x.rate.kind === want.rate);
    return cheapest(all.filter((x) => roomFits(x.room, wants) && rateFits(x.rate, wants))) ?? (input.hotelIds ? cheapest(all) : null);
  };
  // One request asks hotels of one city (ADR 0053): the city of the first hotel chosen.
  const city = chosen[0] ? hotelCity(chosen[0]) : undefined;
  if ((input.items || input.hotelIds) && chosen.some((h) => hotelCity(h) !== city))
    throw new ApiError(422, 'mixed_cities', 'Hotels of different cities are asked in separate requests.');
  const list = chosen.filter((h) => hotelCity(h) === city && bestFor(h));
  if (!list.length) throw new ApiError(422, 'no_hotels', 'No room on Ride2Room meets all of these wishes for this stay. Try with fewer.');
  const holdHours = await getSetting<number>(db, 'hotel.better_price_hold_hours');
  const sample = await getSetting<boolean>(db, 'hotel.sample_answers');
  // A hotel whose company has joined answers in its own panel (ADR 0014); no sample answer stands in for it.
  const joined = await hotelCompanies(db, list.map((h) => h.id));
  return db.transaction(async (tx) => {
    const id = newId();
    const [r] = await tx
      .insert(priceRequest)
      .values({ id, city, customerId: userId, checkIn: s.checkIn, checkOut: s.checkOut, adults: s.adults, childAges: s.childAges, rooms: s.rooms, wants })
      .returning();
    await record(tx, 'price_request', id, 'price_request.sent', actor(userId), { hotels: list.map((h) => h.id), wants });
    for (const h of list) {
      const best = bestFor(h);
      if (!best) continue;
      const [k, sec] = sample && !joined.has(h.id) ? (SAMPLE_PRICE_ANSWERS[h.id] ?? [0, 60]) : [0, 2 * 3600];
      const answerAt = new Date(now.getTime() + sec * 1000);
      await tx.insert(priceOffer).values({
        id: newId(),
        requestId: id,
        hotelId: h.id,
        roomId: best.room.id,
        rate: best.rate.kind,
        wasMinor: best.total * 100,
        totalMinor: k ? Math.round(best.total * k) * 100 : null,
        answerAt,
        expiresAt: new Date(answerAt.getTime() + holdHours * 3600_000),
        status: 'open',
      });
    }
    return r!;
  });
}

export async function getPriceRequest(db: Db, userId: string, id: string, now = new Date()) {
  const [r] = await db
    .select()
    .from(priceRequest)
    .where(and(eq(priceRequest.id, id), eq(priceRequest.customerId, userId)));
  if (!r) throw notFound('price_request');
  const offers = await db.select().from(priceOffer).where(eq(priceOffer.requestId, r.id));
  const answers = offers.map((o) => {
    const done = o.answerAt <= now;
    return {
      id: o.id,
      hotel: { id: o.hotelId, name: hotelById(o.hotelId)?.name },
      room: o.roomId,
      rate: o.rate,
      was: o.wasMinor / 100,
      status: !done ? 'waiting' : o.totalMinor === null ? 'no_lower_price' : o.status === 'taken' ? 'taken' : o.expiresAt <= now ? 'expired' : 'open',
      total: done && o.totalMinor !== null ? o.totalMinor / 100 : null,
      expiresAt: done && o.totalMinor !== null ? o.expiresAt.toISOString() : null,
    };
  });
  return {
    id: r.id,
    stay: { checkIn: r.checkIn, checkOut: r.checkOut, adults: r.adults, childAges: r.childAges, rooms: r.rooms },
    wants: r.wants,
    wishes: describeWants(r.wants),
    stillWaiting: answers.filter((a) => a.status === 'waiting').length,
    answers: answers.sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity)),
  };
}
