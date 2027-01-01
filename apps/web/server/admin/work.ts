import { tripName } from '@/lib/trip';
import { and, count, desc, eq, gte, inArray } from 'drizzle-orm';
import { HOTELS } from '@/lib/hotels';
import { CARS, LEVELS, luggagePieces, type CarType, type Level } from '@/lib/transfers';
import type { Db } from '../db';
import { booking, event, hotelBooking, offer, partnerApplication, provider, transferRequest, user } from '../db/schema';
import { cityMoment } from '@/lib/destinations';

/**
 * What the team works on, read only (ADR 0010): open transfer requests with their offers, recent bookings and the
 * companies. For owners and support. Money, payouts, shares and partner papers are not here yet.
 */

const SINCE_DAYS = 30;
/** At most this many rows of each list, newest or most urgent first, so the page stays fast and shows only what is needed. */
const MAX_ROWS = 200;
const az = (minor: number) => Math.round(minor) / 100;

function who(u: { name: string | null; demo?: boolean } | null | undefined) {
  if (!u) return 'Traveller';
  if (u.demo) return `${u.name} (demo)`; // made-up traveller of the demo activity (ADR 0039)
  if (u.name && u.name.trim()) return u.name.trim();
  return 'Guest';
}

export async function teamWork(db: Db) {
  const since = new Date(Date.now() - SINCE_DAYS * 86400000);

  const companies = await db.select().from(provider).orderBy(provider.name)
    .limit(MAX_ROWS);
  const done = await db
    .select({ providerId: offer.providerId, n: count() })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .where(inArray(booking.status, ['paid', 'completed']))
    .groupBy(offer.providerId);
  const doneBy = new Map(done.map((d) => [d.providerId, d.n]));
  const applications = await db.select().from(partnerApplication).where(eq(partnerApplication.status, 'new')).orderBy(desc(partnerApplication.createdAt))
    .limit(MAX_ROWS);

  // Who invited each applicant (ADR 0046), so the team can judge before letting it in.
  const codes = [...new Set(applications.map((a) => a.referCode).filter((c): c is string => !!c).map((c) => c.toUpperCase()))];
  const inviters = new Map(
    (codes.length ? await db.select({ code: provider.referCode, name: provider.name }).from(provider).where(inArray(provider.referCode, codes)) : []).map((r) => [r.code!, r.name]),
  );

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
    .select({ r: transferRequest, u: { name: user.name, demo: user.demo } })
    .from(transferRequest)
    .leftJoin(user, eq(user.id, transferRequest.customerId))
    .where(eq(transferRequest.status, 'open'))
    .orderBy(transferRequest.offersCloseAt)
    .limit(MAX_ROWS);
  const offers = open.length
    ? await db
        .select({ requestId: offer.requestId, providerId: offer.providerId, totalMinor: offer.totalMinor, visibleAt: offer.visibleAt })
        .from(offer)
        .where(and(inArray(offer.requestId, open.map((o) => o.r.id)), inArray(offer.status, ['active', 'held'])))
    : [];
  const acts = open.length
    ? await db
        .select({ entityId: event.entityId, type: event.type, data: event.data })
        .from(event)
        .where(and(eq(event.entity, 'request'), inArray(event.entityId, open.map((o) => o.r.id)), inArray(event.type, ['request.reminded', 'request.more_time'])))
    : [];
  const now = Date.now();
  const requests = open.map(({ r, u }) => ({
    id: r.id,
    ref: r.ref,
    service: 'transfer',
    from: r.fromPlace,
    to: r.toPlace,
    trip: tripName(r),
    at: r.pickupAt,
    traveller: who(u),
    demo: !!u?.demo, // made-up (ADR 0039): listed, never counted as needing the team
    people: r.people,
    bags: r.luggage ? luggagePieces(r.luggage) : r.bags,
    car: `${LEVELS[r.level as Level]?.name ?? r.level} ${(CARS[r.car as CarType]?.name ?? r.car).toLowerCase()}`,
    offersCloseAt: r.offersCloseAt,
    reminded: acts.filter((a) => a.entityId === r.id && a.type === 'request.reminded').map((a) => String((a.data as { partner?: string }).partner)),
    moreTime: acts.some((a) => a.entityId === r.id && a.type === 'request.more_time'),
    offers: offers.filter((o) => o.requestId === r.id && o.visibleAt.getTime() <= now).map((o) => ({ partner: o.providerId, amount: az(o.totalMinor) })),
  }));

  const rides = await db
    .select({ b: booking, r: transferRequest, o: { providerId: offer.providerId }, u: { name: user.name, demo: user.demo } })
    .from(booking)
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .leftJoin(user, eq(user.id, booking.customerId))
    .where(and(gte(booking.createdAt, since), inArray(booking.status, ['paid', 'completed', 'cancelled'])))
    .orderBy(desc(transferRequest.pickupAt))
    .limit(MAX_ROWS);
  const stays = await db
    .select()
    .from(hotelBooking)
    .where(and(gte(hotelBooking.createdAt, since), inArray(hotelBooking.status, ['waiting_hotel', 'confirmed', 'declined', 'cancelled'])))
    .orderBy(desc(hotelBooking.checkIn))
    .limit(MAX_ROWS);

  const bookings = [
    ...rides.map(({ b, r, o, u }) => ({
      ref: b.ref,
      service: 'transfer',
      title: tripName(r),
      traveller: u?.demo ? who(u) : b.passengerName || who(u),
      demo: !!u?.demo,
      partner: o.providerId,
      at: r.pickupAt,
      amount: az(b.totalMinor),
      status: b.status,
      payment: b.status === 'cancelled' ? 'cancelled' : 'card',
    })),
    ...stays.map((h) => ({
      ref: h.ref,
      service: 'hotel',
      title: `${h.guestName}, ${nights(h.checkIn, h.checkOut)}`,
      traveller: h.guestName,
      partner: `hotel-${h.hotelId}`,
      at: cityMoment(null, h.checkIn, '14:00'),
      amount: az(h.totalMinor),
      status: h.status,
      payment: h.status === 'cancelled' || h.status === 'declined' ? 'cancelled' : h.payAtHotel ? 'at_hotel' : 'card',
    })),
  ];

  return {
    partners,
    applications: applications.map((a) => ({ id: a.id, service: a.service, company: a.company, contact: a.contactName, size: a.size, emailChecked: !!a.emailCheck, sentAt: a.createdAt, invitedBy: (a.referCode && inviters.get(a.referCode)) || null })),
    requests,
    bookings,
    since,
  };
}

function nights(a: string, b: string) {
  const n = Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  return `${n} night${n === 1 ? '' : 's'}`;
}
