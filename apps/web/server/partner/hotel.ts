import { and, asc, eq, gt, gte, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { hotelById, nightsOf, roomsOf } from '@/lib/hotels';
import type { Db } from '../db';
import { hotelBooking, priceOffer, priceRequest } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { hotelAnswer } from '../hotels/service';
import { describeWants } from '@/server/hotels/wants';
import type { Partner } from './service';

/**
 * A hotel's side of the partner panel (ADR 0014): the bookings it must answer within 30 minutes, and the
 * "better price" questions it may answer. Every call is checked against the company's own hotel (provider.listing).
 * The company sees the guest's full name for check-in once it says yes; never the guest's email or phone.
 */

const notHotel = () => new ApiError(403, 'not_a_hotel', 'This page is for hotels on Ride2Room.');

function hotelOf(p: Partner) {
  if (p.company.service !== 'hotel' || !p.company.listing) throw notHotel();
  const h = hotelById(p.company.listing);
  if (!h) throw notHotel();
  return h;
}

/** Only the owner and the front desk (staff) answer for the hotel. */
function canAnswer(p: Partner) {
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'not_allowed', 'Only the owner or the front desk can answer.');
}

const roomName = (hotelId: string, roomId: string) => {
  const h = hotelById(hotelId);
  return (h && roomsOf(h).find((r) => r.id === roomId)?.name) ?? roomId;
};

// Stays this company sold (ADR 0050): guests from before it joined stay with Ride2Room's support.
const SHOWN = ['waiting_hotel', 'confirmed', 'declined', 'cancelled'];

export async function hotelBookingsFor(db: Db, p: Partner, now = new Date()) {
  const h = hotelOf(p);
  const rows = await db
    .select()
    .from(hotelBooking)
    .where(and(eq(hotelBooking.providerId, p.company.id), eq(hotelBooking.hotelId, h.id), inArray(hotelBooking.status, SHOWN)))
    .orderBy(asc(hotelBooking.checkIn));
  return rows.map((b) => ({
    id: b.id,
    ref: b.ref,
    // A booking whose 30 minutes ran out is no longer waiting, even before the clean-up has run.
    status: b.status === 'waiting_hotel' && b.dueAt <= now ? 'expired' : b.status,
    room: { id: b.roomId, name: roomName(b.hotelId, b.roomId) },
    breakfast: b.breakfast,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    nights: nightsOf(b.checkIn, b.checkOut),
    adults: b.adults,
    children: b.childAges.length,
    rooms: b.rooms,
    total: b.totalMinor / 100,
    currency: b.currency,
    payAtHotel: b.payAtHotel,
    // As the approved panel shows: the first name while the hotel decides, the full name once it has said yes.
    guestName: b.status === 'confirmed' ? b.guestName : b.guestName.trim().split(/\s+/)[0]!,
    answerBy: b.status === 'waiting_hotel' ? b.dueAt.toISOString() : null,
  }));
}

export const HotelAnswer = z.object({ answer: z.enum(['yes', 'no']) }).strict();

/** The hotel says yes (the held amount is taken) or no (it is let go) within 30 minutes. */
export async function answerHotelBooking(db: Db, p: Partner, bookingId: string, input: z.infer<typeof HotelAnswer>, now = new Date()) {
  const h = hotelOf(p);
  canAnswer(p);
  const [b] = await db.select({ hotelId: hotelBooking.hotelId, providerId: hotelBooking.providerId }).from(hotelBooking).where(eq(hotelBooking.id, bookingId));
  // Another hotel's booking, or one this company did not sell, looks like no booking.
  if (!b || b.hotelId !== h.id || b.providerId !== p.company.id) throw notFound('booking');
  const done = await hotelAnswer(db, bookingId, input.answer, `user:${p.userId}`, now);
  return { id: done.id, status: done.status };
}

/** "Ask for a better price" questions this hotel can still answer. No traveller details: only the stay. */
export async function hotelPriceQuestions(db: Db, p: Partner, now = new Date()) {
  const h = hotelOf(p);
  const rows = await db
    .select({ o: priceOffer, r: priceRequest })
    .from(priceOffer)
    .innerJoin(priceRequest, eq(priceRequest.id, priceOffer.requestId))
    .where(and(eq(priceOffer.hotelId, h.id), eq(priceOffer.status, 'open'), isNull(priceOffer.totalMinor), gt(priceOffer.answerAt, now)))
    .orderBy(asc(priceOffer.answerAt));
  return rows.map(({ o, r }) => ({
    id: o.id,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    nights: nightsOf(r.checkIn, r.checkOut),
    adults: r.adults,
    children: r.childAges.length,
    rooms: r.rooms,
    room: { id: o.roomId, name: roomName(o.hotelId, o.roomId) },
    rate: o.rate,
    breakfast: o.rate === 'flex' || h.stars === 5,
    shown: o.wasMinor / 100,
    answerBy: o.answerAt.toISOString(),
    /** What the traveller asked for beyond the basics (ADR 0033), as plain lines. */
    wishes: describeWants(r.wants),
  }));
}

export const PriceAnswer = z
  .object({
    /** The lower total for the whole stay, AZN; null: no lower price. */
    total: z.number().positive().max(100000).nullable(),
  })
  .strict();

/** The hotel's answer to one "better price" question. A lower price is held for the traveller, as the page promises. */
export async function answerPriceQuestion(db: Db, p: Partner, offerId: string, input: z.infer<typeof PriceAnswer>, now = new Date()) {
  const h = hotelOf(p);
  canAnswer(p);
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(priceOffer).where(eq(priceOffer.id, offerId)).for('update');
    if (!o || o.hotelId !== h.id) throw notFound('price_question');
    if (o.status !== 'open' || o.totalMinor !== null || o.answerAt <= now) throw new ApiError(409, 'already_answered', 'This question is closed.');
    const total = input.total === null ? null : Math.round(input.total * 100);
    if (total !== null && total >= o.wasMinor) throw new ApiError(422, 'not_lower', `The new price must be lower than ${o.wasMinor / 100} AZN.`);
    const hold = o.expiresAt.getTime() - o.answerAt.getTime();
    await tx
      .update(priceOffer)
      .set({ totalMinor: total, answerAt: now, expiresAt: new Date(now.getTime() + hold) })
      .where(eq(priceOffer.id, o.id));
    await record(tx, 'price_offer', o.id, total === null ? 'price_offer.no_lower_price' : 'price_offer.lower_price', `user:${p.userId}`, {
      wasMinor: o.wasMinor,
      totalMinor: total,
    });
    return { id: o.id, total: total === null ? null : total / 100 };
  });
}
