import { and, count, desc, eq, gte, inArray } from 'drizzle-orm';
import { HOTELS } from '@/lib/hotels';
import { CARS, LEVELS, luggagePieces, type CarType, type Level } from '@/lib/transfers';
import type { Db } from '../db';
import { booking, hotelBooking, offer, partnerApplication, provider, transferRequest, user } from '../db/schema';

/**
 * What the team works on, read only (ADR 0010): open transfer requests with their offers, recent bookings and the
 * companies. For owners and support. Money, payouts, shares and partner papers are not here yet.
 */

const SINCE_DAYS = 30;
const az = (minor: number) => Math.round(minor) / 100;

function who(u: { name: string | null } | null | undefined) {
  if (!u) return 'Traveller';
  if (u.name && u.name.trim()) return u.name.trim();
  return 'Guest';
}

export async function teamWork(db: Db) {
  const since = new Date(Date.now() - SINCE_DAYS * 86400000);

  const companies = await db.select().from(provider).orderBy(provider.name);
  const done = await db
    .select({ providerId: offer.providerId, n: count() })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .where(inArray(booking.status, ['paid', 'completed']))
    .groupBy(offer.providerId);
  const doneBy = new Map(done.map((d) => [d.providerId, d.n]));
  const applications = await db.select().from(partnerApplication).where(eq(partnerApplication.status, 'new')).orderBy(desc(partnerApplication.createdAt));

  const partners = [
    ...companies.map((p) => ({
      id: p.id,
      name: p.name,
      service: p.service,
      rating: p.rating == null ? null : p.rating / 10,
      reviews: p.reviews,
      bookings: doneBy.get(p.id) ?? 0,
      sample: p.sample,
      since: p.createdAt,
    })),
    ...HOTELS.map((h) => ({ id: `hotel-${h.id}`, name: h.name, service: 'hotel', rating: null, reviews: 0, bookings: 0, sample: true, since: null })),
  ];

  const open = await db
    .select({ r: transferRequest, u: { name: user.name } })
    .from(transferRequest)
    .leftJoin(user, eq(user.id, transferRequest.customerId))
    .where(eq(transferRequest.status, 'open'))
    .orderBy(transferRequest.offersCloseAt);
  const offers = open.length
    ? await db
        .select({ requestId: offer.requestId, providerId: offer.providerId, totalMinor: offer.totalMinor, visibleAt: offer.visibleAt })
        .from(offer)
        .where(and(inArray(offer.requestId, open.map((o) => o.r.id)), inArray(offer.status, ['active', 'held'])))
    : [];
  const now = Date.now();
  const requests = open.map(({ r, u }) => ({
    id: r.id,
    ref: r.ref,
    service: 'transfer',
    from: r.fromPlace,
    to: r.toPlace,
    at: r.pickupAt,
    traveller: who(u),
    people: r.people,
    bags: r.luggage ? luggagePieces(r.luggage) : r.bags,
    car: `${LEVELS[r.level as Level]?.name ?? r.level} ${(CARS[r.car as CarType]?.name ?? r.car).toLowerCase()}`,
    offersCloseAt: r.offersCloseAt,
    offers: offers.filter((o) => o.requestId === r.id && o.visibleAt.getTime() <= now).map((o) => ({ partner: o.providerId, amount: az(o.totalMinor) })),
  }));

  const rides = await db
    .select({ b: booking, r: transferRequest, o: { providerId: offer.providerId }, u: { name: user.name } })
    .from(booking)
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .leftJoin(user, eq(user.id, booking.customerId))
    .where(and(gte(booking.createdAt, since), inArray(booking.status, ['paid', 'completed', 'cancelled'])))
    .orderBy(desc(transferRequest.pickupAt));
  const stays = await db
    .select()
    .from(hotelBooking)
    .where(and(gte(hotelBooking.createdAt, since), inArray(hotelBooking.status, ['waiting_hotel', 'confirmed', 'declined', 'cancelled'])))
    .orderBy(desc(hotelBooking.checkIn));

  const bookings = [
    ...rides.map(({ b, r, o, u }) => ({
      ref: b.ref,
      service: 'transfer',
      title: `${r.fromPlace} to ${r.toPlace}`,
      traveller: b.passengerName || who(u),
      partner: o.providerId,
      at: r.pickupAt,
      amount: az(b.totalMinor),
      status: b.status,
      paid: b.status !== 'held',
    })),
    ...stays.map((h) => ({
      ref: h.ref,
      service: 'hotel',
      title: `${h.guestName}, ${nights(h.checkIn, h.checkOut)}`,
      traveller: h.guestName,
      partner: `hotel-${h.hotelId}`,
      at: new Date(`${h.checkIn}T14:00:00+04:00`),
      amount: az(h.totalMinor),
      status: h.status,
      paid: !h.payAtHotel,
    })),
  ];

  return {
    partners,
    applications: applications.map((a) => ({ id: a.id, service: a.service, company: a.company, contact: a.contactName, size: a.size, sentAt: a.createdAt })),
    requests,
    bookings,
    since,
  };
}

function nights(a: string, b: string) {
  const n = Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  return `${n} night${n === 1 ? '' : 's'}`;
}
