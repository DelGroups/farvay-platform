import { and, eq, gte, inArray, notInArray, sql, isNotNull } from 'drizzle-orm';
import { HOTELS } from '@/lib/hotels';
import type { Db } from '../db';
import { booking, hotelBooking, hotelPayment, offer, payment, priceRequest, provider, supportCase, ticketItem, ticketOrder, ticketPayment, transferRequest, user } from '../db/schema';
import { rulesFor } from '../partner/service';

/**
 * Reports for owners and the money team (ADR 0017): the last 30 days, from the bookings and payments themselves.
 * Visits and searches need web analytics, which is not set up, so the way to a booking starts where the server sees it.
 * "Ride2Room kept" is an estimate from the share rules in the database; it is empty until those rules are set.
 */

const DAYS = 30;
const az = (minor: number) => Math.round(minor) / 100;
const share = (v: unknown) => (typeof v === 'number' && v >= 0 && v < 100 ? v : null);
const count = (rows: { n: number }[]) => rows[0]?.n ?? 0;

export async function reports(db: Db, now = new Date()) {
  const since = new Date(now.getTime() - DAYS * 864e5);
  const n = sql<number>`count(*)::int`;
  // Real numbers only: the made-up travellers of the demo activity are left out (ADR 0039).
  const demo = (await db.select({ id: user.id }).from(user).where(eq(user.demo, true))).map((u) => u.id);
  const notDemo = (col: typeof transferRequest.customerId | typeof booking.customerId) => (demo.length ? [notInArray(col, demo)] : []);

  // The way to a booking, as far as the server sees it.
  const asked =
    count(await db.select({ n }).from(transferRequest).where(and(gte(transferRequest.createdAt, since), ...notDemo(transferRequest.customerId)))) +
    count(await db.select({ n }).from(priceRequest).where(gte(priceRequest.createdAt, since))) +
    count(await db.select({ n }).from(hotelBooking).where(gte(hotelBooking.createdAt, since))) +
    count(await db.select({ n }).from(ticketOrder).where(gte(ticketOrder.createdAt, since)));
  const pays = {
    ride: await db
      .select({ amount: payment.amountMinor, status: payment.status, bookingId: payment.bookingId })
      .from(payment)
      .innerJoin(booking, eq(booking.id, payment.bookingId))
      .where(and(gte(payment.createdAt, since), ...notDemo(booking.customerId))),
    hotel: await db
      .select({ amount: hotelPayment.amountMinor, refunded: hotelPayment.refundedMinor, status: hotelPayment.status, bookingId: hotelPayment.bookingId })
      .from(hotelPayment)
      .where(gte(hotelPayment.createdAt, since)),
    ticket: await db
      .select({ amount: ticketPayment.amountMinor, refunded: ticketPayment.refundedMinor, status: ticketPayment.status, orderId: ticketPayment.orderId })
      .from(ticketPayment)
      .where(gte(ticketPayment.createdAt, since)),
  };
  const startedToPay = pays.ride.length + pays.hotel.length + pays.ticket.length;

  const rides = await db
    .select({ id: booking.id, total: booking.totalMinor, status: booking.status, providerId: offer.providerId })
    .from(booking)
    .innerJoin(offer, sql`${offer.id} = ${booking.offerId}`)
    .where(and(gte(booking.createdAt, since), inArray(booking.status, ['paid', 'completed']), ...notDemo(booking.customerId)));
  const stays = await db
    .select({ id: hotelBooking.id, total: hotelBooking.totalMinor, car: hotelBooking.carMinor, hotelId: hotelBooking.hotelId, providerId: hotelBooking.providerId, payAtHotel: hotelBooking.payAtHotel })
    .from(hotelBooking)
    .where(and(gte(hotelBooking.createdAt, since), inArray(hotelBooking.status, ['confirmed'])));
  const orders = await db
    .select({ id: ticketOrder.id, total: ticketOrder.totalMinor })
    .from(ticketOrder)
    .where(and(gte(ticketOrder.createdAt, since), inArray(ticketOrder.status, ['paid'])));
  // An airport car booked with a stay is part of that stay (one payment), so it is not counted again as a ride.
  const withStay = new Set(
    (await db.select({ id: hotelBooking.rideBookingId }).from(hotelBooking).where(isNotNull(hotelBooking.rideBookingId))).map((r) => r.id),
  );
  const ownRides = rides.filter((r) => !withStay.has(r.id));
  const booked = ownRides.length + stays.length + orders.length;

  // Money that stayed with Ride2Room's payments: taken minus what went back.
  const kept = (rows: { amount: number; refunded?: number; status: string }[], ok: string[]) =>
    rows.filter((r) => ok.includes(r.status)).reduce((s, r) => s + r.amount - (r.refunded ?? 0), 0);
  const paid = {
    Rides: kept(pays.ride, ['succeeded']),
    Hotels: kept(pays.hotel, ['captured', 'partly_refunded']),
    Tickets: kept(pays.ticket, ['captured', 'partly_refunded']),
  };
  const rules = await rulesFor(db);
  const shares = { Rides: share(rules['share.car']), Hotels: share(rules['share.room']), Tickets: share(rules['share.tick']) };
  const counts = { Rides: ownRides.length, Hotels: stays.length, Tickets: orders.length };
  const services = (['Rides', 'Hotels', 'Tickets'] as const).map((s) => ({
    service: s,
    bookings: counts[s],
    paid: az(paid[s]),
    keptEstimate: shares[s] === null ? null : az(paid[s] * (shares[s]! / 100)),
    usual: counts[s] ? az(paid[s] / counts[s]) : 0,
  }));
  const all = services.reduce((a, s) => ({ bookings: a.bookings + s.bookings, paid: a.paid + s.paid }), { bookings: 0, paid: 0 });
  const allKept = services.every((s) => s.keptEstimate !== null) ? services.reduce((x, s) => x + s.keptEstimate!, 0) : null;

  // Partners: bookings won in the period, rating, and cases travellers opened about their bookings.
  const companies = await db.select().from(provider);
  const cases = await db
    .select({ kind: supportCase.aboutKind, id: supportCase.aboutId })
    .from(supportCase)
    .where(gte(supportCase.createdAt, since));
  const caseIds = new Set(cases.map((c) => `${c.kind}:${c.id}`));
  const items = orders.length
    ? await db.select({ orderId: ticketItem.orderId, placeId: ticketItem.placeId }).from(ticketItem).where(inArray(ticketItem.orderId, orders.map((o) => o.id)))
    : [];
  const partners = companies
    .map((p) => {
      let won = 0,
        complaints = 0;
      if (p.service === 'transfer')
        for (const r of rides.filter((r) => r.providerId === p.id)) {
          won++;
          if (caseIds.has(`transfer:${r.id}`)) complaints++;
        }
      if (p.service === 'hotel' && p.listing)
        for (const h of stays.filter((h) => h.providerId === p.id)) {
          won++;
          if (caseIds.has(`hotel:${h.id}`)) complaints++;
        }
      if (p.service === 'ticket' && p.listing) {
        const mine = new Set(items.filter((i) => i.placeId === p.listing).map((i) => i.orderId));
        won = mine.size;
        complaints = [...mine].filter((o) => caseIds.has(`ticket:${o}`)).length;
      }
      return { id: p.id, name: p.name, sample: p.sample, service: p.service, bookings: won, rating: p.rating ?? null, reviews: p.reviews ?? 0, complaints };
    })
    .sort((a, b) => b.bookings - a.bookings);

  return {
    since: since.toISOString(),
    until: now.toISOString(),
    way: [
      { step: 'Asked for a price or started a booking', count: asked },
      { step: 'Started to pay', count: startedToPay },
      { step: 'Booked', count: booked },
    ],
    services,
    total: { bookings: all.bookings, paid: Math.round(all.paid * 100) / 100, keptEstimate: allKept },
    partners,
    sharesSet: Object.values(shares).every((s) => s !== null),
    hotelsAtDesk: stays.filter((s) => s.payAtHotel).length,
    hotelsKnown: HOTELS.length,
  };
}
