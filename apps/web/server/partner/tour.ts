import { and, asc, eq, gt, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { LANGS, tourById } from '@/lib/tours';
import { bakuToday } from '@/lib/hotels';
import type { Db } from '../db';
import { tourBooking, tourOffer, tourPayment } from '../db/schema';
import { sendNotice } from '../email';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { CONTACT } from '../reviews';
import { getSetting } from '../settings';
import { quietly, travellerEmail } from '../tours';
import type { Partner } from './service';

/**
 * A tour company's side of the partner panel (ADR 0030): the private tour requests it may answer, its own offers, and
 * the tours it won. Before a traveller pays, the company sees only the first name; after, the full name and the pick-up
 * place for the day. Never the traveller's email or phone: contact goes through Ride2Room.
 */

const notTour = () => new ApiError(403, 'not_a_tour_company', 'This page is for tour companies on Ride2Room.');
function tourCompany(p: Partner) {
  if (p.company.service !== 'tour') throw notTour();
}
function canOffer(p: Partner) {
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'role_cannot_offer', 'Only the owner or office staff can send prices.');
}
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? '';
const tourName = (id: string) => tourById(id)?.name ?? id;

function trip(b: typeof tourBooking.$inferSelect) {
  return {
    tour: { id: b.tourId, name: tourName(b.tourId), days: tourById(b.tourId)?.days ?? 1 },
    day: b.day,
    start: b.startAt,
    adults: b.adults,
    children: b.children,
    car: b.car,
    lang: b.lang,
    bags: b.bags,
    // Already cleaned of phone numbers, emails and links when the traveller sent it.
    note: b.note,
  };
}

function offerView(o: typeof tourOffer.$inferSelect, now: Date) {
  return {
    id: o.id,
    price: o.priceMinor / 100,
    includes: o.detail,
    status: o.status === 'open' && o.validUntil <= now ? 'ended' : o.status,
    validUntil: o.validUntil,
  };
}

/**
 * Private requests still taking offers, for tours from today on, made since the company joined; each with the company's
 * own offer if it sent one. The pick-up place (a hotel or street in Baku) is shown only once the tour is paid.
 */
export async function tourRequestsFor(db: Db, p: Partner, now = new Date()) {
  tourCompany(p);
  const rows = await db
    .select()
    .from(tourBooking)
    .where(
      and(
        eq(tourBooking.mode, 'private'),
        eq(tourBooking.status, 'asking'),
        gt(tourBooking.answerBy, now),
        gte(tourBooking.day, bakuToday(now)),
        gte(tourBooking.createdAt, p.company.createdAt),
      ),
    )
    .orderBy(asc(tourBooking.answerBy))
    .limit(200);
  const mine = rows.length
    ? await db
        .select()
        .from(tourOffer)
        .where(and(eq(tourOffer.providerId, p.company.id), inArray(tourOffer.bookingId, rows.map((r) => r.id))))
    : [];
  return {
    requests: rows.map((b) => {
      const o = mine.find((x) => x.bookingId === b.id);
      return {
        id: b.id,
        ref: b.ref,
        ...trip(b),
        firstName: firstName(b.guestName),
        offersUntil: b.answerBy,
        yourOffer: o ? offerView(o, now) : null,
        links: { offer: `/api/v1/partner/tour/requests/${b.id}/offers` },
      };
    }),
  };
}

const Includes = z
  .object({
    tickets: z.boolean(),
    lunch: z.boolean(),
    carYear: z.number().int().min(2000).max(2100),
    langs: z.array(z.enum(LANGS)).min(1).max(6),
    note: z.string().trim().max(200).optional(),
  })
  .strict();
export const TourOfferInput = z.object({ price: z.number().positive().max(20000), includes: Includes }).strict();

/** The company's price for the whole private tour, once per request. It stays open for the setting's hours (24). */
export async function sendTourOffer(db: Db, p: Partner, bookingId: string, input: z.infer<typeof TourOfferInput>, now = new Date()) {
  tourCompany(p);
  canOffer(p);
  const hours = await getSetting<number>(db, 'tour.offer_hours');
  const out = await db.transaction(async (tx) => {
    const [b] = await tx.select().from(tourBooking).where(eq(tourBooking.id, bookingId)).for('update');
    if (!b || b.mode !== 'private' || b.createdAt < p.company.createdAt) throw notFound('request');
    if (b.status !== 'asking' || !b.answerBy || b.answerBy <= now) throw new ApiError(409, 'request_closed', 'This traveller is no longer taking offers.');
    const tour = tourById(b.tourId);
    if (tour && !input.includes.langs.includes(b.lang as (typeof LANGS)[number]))
      throw new ApiError(422, 'language_needed', `The traveller asked for a guide who speaks ${b.lang}.`);
    const id = newId();
    const priceMinor = Math.round(input.price * 100);
    const note = input.includes.note ? input.includes.note.replace(new RegExp(CONTACT.source, 'gi'), '[removed]') : undefined;
    const [o] = await tx
      .insert(tourOffer)
      .values({
        id,
        bookingId: b.id,
        providerId: p.company.id,
        priceMinor,
        detail: { ...input.includes, note },
        status: 'open',
        validUntil: new Date(now.getTime() + hours * 3600e3),
      })
      .onConflictDoNothing()
      .returning();
    if (!o) throw new ApiError(409, 'already_offered', 'Your company already sent a price for this request.');
    await record(tx, 'tour_offer', id, 'tour_offer.sent', `partner:${p.userId}`, { bookingId: b.id, priceMinor, provider: p.company.id });
    return { o, b };
  });
  // The traveller hears of the offer at the address they signed in with (checked by a code), never the typed one.
  await quietly(async () => {
    const to = await travellerEmail(db, out.b.customerId);
    if (to)
      await sendNotice(
        to,
        `A new offer for your ${tourName(out.b.tourId)} tour`,
        `${p.company.name} offers ${input.price} AZN for the whole tour on ${out.b.day}. See and choose the offers in your account under My trips. Your booking: ${out.b.ref}.`,
      );
  });
  return { offer: offerView(out.o, now) };
}

/** The tours the company won and the traveller paid (or cancelled after paying), with what the day needs. */
export async function tourBookingsFor(db: Db, p: Partner, now = new Date()) {
  tourCompany(p);
  const rows = await db
    .select()
    .from(tourBooking)
    .where(and(eq(tourBooking.providerId, p.company.id), inArray(tourBooking.status, ['paid', 'cancelled'])))
    .orderBy(asc(tourBooking.day))
    .limit(300);
  // A cancelled booking shows only if it had been paid: one dropped before paying was never the company's.
  const paidOnce = new Set(
    rows.length
      ? (
          await db
            .select({ b: tourPayment.bookingId })
            .from(tourPayment)
            .where(and(inArray(tourPayment.bookingId, rows.map((r) => r.id)), inArray(tourPayment.status, ['captured', 'refunded'])))
        ).map((x) => x.b)
      : [],
  );
  // What the company promised in its chosen offer (tickets, lunch, car year, languages), shown on its booking.
  const offerIds = rows.map((r) => r.offerId).filter((x): x is string => !!x);
  const offers = offerIds.length
    ? await db
        .select()
        .from(tourOffer)
        .where(and(inArray(tourOffer.id, offerIds), eq(tourOffer.providerId, p.company.id)))
    : [];
  return {
    bookings: rows
      .filter((b) => b.status === 'paid' || paidOnce.has(b.id))
      .map((b) => ({
        id: b.id,
        ref: b.ref,
        status: b.status,
        ...trip(b),
        name: b.status === 'paid' ? b.guestName : firstName(b.guestName),
        pickUp: b.status === 'paid' ? b.place : null,
        total: b.totalMinor === null ? null : b.totalMinor / 100,
        currency: b.currency,
        past: b.day < bakuToday(now),
        includes: offers.find((o) => o.id === b.offerId)?.detail ?? null,
      })),
  };
}
