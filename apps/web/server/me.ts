import { tripName } from '@/lib/trip';
import { and, desc, eq, inArray, isNotNull, isNull, lt, notLike } from 'drizzle-orm';
import { z } from 'zod';
import { bakuToday, hotelById, nightsOf } from '@/lib/hotels';
import type { Db } from './db';
import { placeById, comboById } from '@/lib/tickets';
import { eventById } from '@/lib/events';
import { account, booking, bookingMessage, event, userDevice, hotelBooking, priceRequest, provider, review, serviceText, session, supportCase, supportMessage, ticketItem, ticketOrder, tourBooking, tourOffer, transferRequest, trip, user } from './db/schema';
import { tourById } from '@/lib/tours';
import { textsFor } from './sms';
import { caseView } from './support/service';
import { ApiError } from './errors';
import { record } from './events';
import { refreshRating } from './reviews';
import { exportCommunity, purgeCommunity } from './community/account';

/**
 * The traveller's own account: profile, trips, a copy of their data, and deleting it (CLAUDE.md: view, export, delete).
 * Every query here is filtered by the signed-in user's id; nobody else's data can come back.
 */

/** Days a deleted account can still be brought back by signing in. After that it is wiped. */
export const RESTORE_DAYS = 30;

export async function profile(db: Db, userId: string) {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u) throw new ApiError(404, 'not_found', 'No such account.');
  const ways = await db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId));
  return {
    id: u.id,
    name: u.name,
    email: u.isAnonymous ? null : u.email,
    guest: Boolean(u.isAnonymous),
    country: u.country,
    signInWith: { google: ways.some((w) => w.providerId === 'google'), apple: ways.some((w) => w.providerId === 'apple') },
    createdAt: u.createdAt.toISOString(),
    links: { trips: '/api/v1/me/trips', export: '/api/v1/me/export' },
  };
}

export const ProfileInput = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    country: z.string().trim().min(2).max(60).optional(),
  })
  .strict();

export async function updateProfile(db: Db, userId: string, input: z.infer<typeof ProfileInput>) {
  if (input.name === undefined && input.country === undefined) return profile(db, userId);
  await db
    .update(user)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(user.id, userId));
  return profile(db, userId);
}

type Trip = {
  id: string;
  kind: 'transfer' | 'hotel' | 'ticket' | 'tour';
  ref: string;
  title: string;
  date: string;
  when: string;
  status: string;
  total: number;
  currency: string;
  tab: 'upcoming' | 'past' | 'cancelled';
  links: { self: string; cancel?: string; page: string };
  /** After a ride, tour or stay with a company on Ride2Room: can = a review may be written, done = already written. */
  review?: 'can' | 'done';
  /** GET reads the traveller's review, POST writes it once. */
  reviewLink?: string;
};

const GONE_TRANSFER = ['cancelled', 'expired'];
const GONE_HOTEL = ['cancelled', 'declined', 'expired'];
const GONE_TICKET = ['cancelled', 'expired'];
const GONE_TOUR = ['cancelled', 'withdrawn', 'expired'];

/** Puts the review state and its address on a trip (the links stay one object). */
function withReview(r: { review?: 'can' | 'done'; rl?: string }) {
  return r.review ? { review: r.review, reviewLink: r.rl } : {};
}

function bakuDate(d: Date) {
  return new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);
}

/** Trips in the account: transfers, hotels and tickets, split the way the account page shows them. */
export async function trips(db: Db, userId: string, now = new Date()) {
  const today = bakuToday(now);
  const rides = await db
    .select({ b: booking, r: transferRequest })
    .from(booking)
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(eq(booking.customerId, userId))
    .orderBy(desc(transferRequest.pickupAt));
  const stays = await db.select().from(hotelBooking).where(eq(hotelBooking.customerId, userId)).orderBy(desc(hotelBooking.checkIn));
  const orders = await db.select().from(ticketOrder).where(eq(ticketOrder.customerId, userId)).orderBy(desc(ticketOrder.createdAt)).limit(100);
  const items = orders.length ? await db.select().from(ticketItem).where(inArray(ticketItem.orderId, orders.map((o) => o.id))) : [];
  const tours = await db.select().from(tourBooking).where(eq(tourBooking.customerId, userId)).orderBy(desc(tourBooking.createdAt)).limit(100);
  const written = new Set((await db.select({ k: review.kind, id: review.bookingId }).from(review).where(eq(review.customerId, userId))).map((r) => `${r.k}:${r.id}`));
  // Only the company that sold the stay (ADR 0050), as writeReview checks.
  const soldBy = (h: typeof hotelBooking.$inferSelect) => !!h.providerId;
  const rate = (kind: 'ride' | 'tour' | 'hotel', id: string, can: boolean, base: string) =>
    written.has(`${kind}:${id}`) ? { review: 'done' as const, rl: `${base}/review` } : can ? { review: 'can' as const, rl: `${base}/review` } : {};
  const open = await db
    .select()
    .from(transferRequest)
    .where(and(eq(transferRequest.customerId, userId), eq(transferRequest.status, 'open')))
    .orderBy(desc(transferRequest.createdAt));

  // A request sent from the trip planner opens its whole plan there, with every part's offers (ADR 0040).
  const tripIds = [...new Set(open.map((r) => r.tripId).filter((x): x is string => !!x))];
  const plans = tripIds.length ? await db.select({ id: trip.id, plan: trip.plan }).from(trip).where(and(inArray(trip.id, tripIds), eq(trip.customerId, userId))) : [];
  const planLink = new Map(plans.map((t) => [t.id, `/plan?trip=${t.id}${(t.plan as { addr?: string | null }).addr ? `#${(t.plan as { addr: string }).addr}` : ''}`]));

  const list: Trip[] = [
    ...rides.map(({ b, r }): Trip => {
      const date = bakuDate(r.pickupAt);
      const time = new Date(r.pickupAt.getTime() + 4 * 3600e3).toISOString().slice(11, 16);
      return {
        id: b.id,
        kind: 'transfer',
        ref: b.ref,
        title: tripName(r),
        date,
        when: `${date}, ${time}, ${r.people} ${r.people === 1 ? 'person' : 'people'}`,
        status: b.status,
        total: b.totalMinor / 100,
        currency: b.currency,
        tab: GONE_TRANSFER.includes(b.status) ? 'cancelled' : date < today ? 'past' : 'upcoming',
        links: { self: `/api/v1/bookings/${b.id}`, cancel: `/api/v1/bookings/${b.id}/cancel`, page: '/baku/transfers' },
        ...withReview(rate('ride', b.id, b.status === 'completed', `/api/v1/bookings/${b.id}`)),
      };
    }),
    ...stays.map((h): Trip => {
      const n = nightsOf(h.checkIn, h.checkOut);
      const people = h.adults + h.childAges.length;
      return {
        id: h.id,
        kind: 'hotel',
        ref: h.ref,
        title: hotelById(h.hotelId)?.name ?? h.hotelId,
        date: h.checkIn,
        when: `${h.checkIn}, ${n} ${n === 1 ? 'night' : 'nights'}, ${people} ${people === 1 ? 'person' : 'people'}`,
        status: h.status,
        total: h.totalMinor / 100,
        currency: h.currency,
        tab: GONE_HOTEL.includes(h.status) ? 'cancelled' : h.checkOut <= today ? 'past' : 'upcoming',
        links: { self: `/api/v1/hotels/bookings/${h.id}`, cancel: `/api/v1/hotels/bookings/${h.id}/cancel`, page: `/baku/hotels#hotel-${h.hotelId}` },
        ...withReview(rate('hotel', h.id, h.status === 'confirmed' && h.checkOut <= today && soldBy(h), `/api/v1/hotels/bookings/${h.id}`)),
      };
    }),
    ...orders.flatMap((o): Trip[] => {
      const mine = items.filter((i) => i.orderId === o.id).sort((a, b) => a.day.localeCompare(b.day));
      const first = mine[0];
      if (!first) return [];
      const ev = first.kind === 'event';
      // An event order is one date of one event, one ticket per seat (ADR 0036).
      const names = ev ? [eventById(first.placeId)?.t ?? first.placeId] : mine.map((i) => (i.comboId ? comboById(i.comboId)?.name : placeById(i.placeId)?.name) ?? i.placeId);
      const people = ev ? mine.length : mine.reduce((n, i) => Math.max(n, i.people), 0);
      const last = mine[mine.length - 1]!.day;
      // An unpaid order past its time is shown as ended even before anyone opens it again.
      const status = o.status === 'awaiting_payment' && o.dueAt <= now ? 'expired' : o.status;
      return [
        {
          id: o.id,
          kind: 'ticket',
          ref: o.ref,
          title: names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0]!,
          date: first.day,
          when: `${first.day}${first.slot ? `, ${first.slot}` : ''}, ${people} ${ev ? (people === 1 ? 'ticket' : 'tickets') : people === 1 ? 'person' : 'people'}`,
          status,
          total: o.totalMinor / 100,
          currency: o.currency,
          tab: GONE_TICKET.includes(status) ? 'cancelled' : last < today ? 'past' : 'upcoming',
          links: { self: `/api/v1/tickets/orders/${o.id}`, cancel: `/api/v1/tickets/orders/${o.id}/cancel`, page: ev ? `/baku/events#event-${first.placeId}` : `/baku/tickets#ticket-${first.placeId}` },
        },
      ];
    }),
    ...tours.map((b): Trip => {
      const t = tourById(b.tourId);
      const people = b.adults + b.children;
      const status = b.status === 'awaiting_payment' && b.dueAt && b.dueAt <= now ? (b.mode === 'private' ? 'asking' : 'expired') : b.status;
      const last = t && t.days === 2 ? new Date(Date.parse(`${b.day}T00:00:00Z`) + 864e5).toISOString().slice(0, 10) : b.day;
      return {
        id: b.id,
        kind: 'tour',
        ref: b.ref,
        title: t?.name ?? b.tourId,
        date: b.day,
        when: `${b.day}, ${b.startAt}, ${people} ${people === 1 ? 'person' : 'people'}${b.mode === 'group' ? ', small group' : ''}`,
        status,
        total: (b.totalMinor ?? 0) / 100,
        currency: b.currency,
        tab: GONE_TOUR.includes(status) ? 'cancelled' : last < today ? 'past' : 'upcoming',
        links: { self: `/api/v1/tours/bookings/${b.id}`, cancel: `/api/v1/tours/bookings/${b.id}/cancel`, page: `/baku/tours#tour-${b.tourId}` },
        ...withReview(rate('tour', b.id, status === 'paid' && !!b.providerId && last < today, `/api/v1/tours/bookings/${b.id}`)),
      };
    }),
  ];
  const byDate = (a: Trip, b: Trip) => a.date.localeCompare(b.date);
  return {
    requests: open.map((r) => ({
      id: r.id,
      ref: r.ref,
      title: tripName(r),
      date: bakuDate(r.pickupAt),
      offersCloseAt: r.offersCloseAt.toISOString(),
      links: {
        self: `/api/v1/transfers/requests/${r.id}`,
        offers: `/api/v1/transfers/requests/${r.id}/offers`,
        ...(r.tripId && planLink.has(r.tripId) ? { plan: planLink.get(r.tripId)! } : {}),
      },
    })),
    upcoming: list.filter((t) => t.tab === 'upcoming').sort(byDate),
    past: list.filter((t) => t.tab === 'past').sort(byDate).reverse(),
    cancelled: list.filter((t) => t.tab === 'cancelled'),
  };
}

/** A copy of everything Ride2Room keeps about the traveller, as one JSON file. Sign-in secrets are left out. */
export async function exportData(db: Db, userId: string) {
  const ways = await db
    .select({ providerId: account.providerId, createdAt: account.createdAt })
    .from(account)
    .where(eq(account.userId, userId));
  const devices = await db
    .select({ createdAt: session.createdAt, expiresAt: session.expiresAt, userAgent: session.userAgent })
    .from(session)
    .where(eq(session.userId, userId));
  const requests = await db.select().from(transferRequest).where(eq(transferRequest.customerId, userId));
  const rides = await db.select().from(booking).where(eq(booking.customerId, userId));
  const stays = await db.select().from(hotelBooking).where(eq(hotelBooking.customerId, userId));
  const asks = await db.select().from(priceRequest).where(eq(priceRequest.customerId, userId));
  const trips = await db.select().from(trip).where(eq(trip.customerId, userId));
  const orders = await db.select().from(ticketOrder).where(eq(ticketOrder.customerId, userId));
  const tours = await db.select().from(tourBooking).where(eq(tourBooking.customerId, userId));
  const tourOffers = tours.length ? await db.select().from(tourOffer).where(inArray(tourOffer.bookingId, tours.map((t) => t.id))) : [];
  const reviews = await db.select().from(review).where(eq(review.customerId, userId));
  const chats = await db
    .select({ bookingId: bookingMessage.bookingId, from: bookingMessage.from, text: bookingMessage.text, at: bookingMessage.at })
    .from(bookingMessage)
    .innerJoin(booking, eq(booking.id, bookingMessage.bookingId))
    .where(eq(booking.customerId, userId));
  const cases = await db.select().from(supportCase).where(eq(supportCase.customerId, userId)).orderBy(supportCase.createdAt);
  const caseMsgs = cases.length ? await db.select().from(supportMessage).where(inArray(supportMessage.caseId, cases.map((c) => c.id))).orderBy(supportMessage.createdAt) : [];
  const tickets = orders.length ? await db.select().from(ticketItem).where(inArray(ticketItem.orderId, orders.map((o) => o.id))) : [];
  const history = await db
    .select()
    .from(event)
    .where(eq(event.actor, `user:${userId}`))
    .orderBy(event.at);
  return {
    madeAt: new Date().toISOString(),
    profile: await profile(db, userId),
    signInWays: ways,
    devices,
    transferRequests: requests,
    transferBookings: rides,
    hotelBookings: stays,
    priceRequests: asks,
    trips,
    ticketOrders: orders.map((o) => ({ ...o, tickets: tickets.filter((t) => t.orderId === o.id) })),
    tourBookings: tours.map((t) => ({ ...t, offers: tourOffers.filter((o) => o.bookingId === t.id) })),
    reviews,
    chats,
    supportCases: cases.map((c) => caseView(c, caseMsgs.filter((m) => m.caseId === c.id))),
    serviceTexts: await textsFor(db, rides.map((r) => r.id)),
    community: await exportCommunity(db, userId),
    history,
    assistantMemory: [],
  };
}

/**
 * Deleting the account: everyone is signed out now and the account is closed. Signing in within 30 days brings it back
 * (the design says so). Bookings and payment history stay as the law and the append-only rule need them,
 * and the person's own details on them are wiped by purgeDeleted after 30 days.
 */
export async function deleteAccount(db: Db, userId: string, now = new Date()) {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u) throw new ApiError(404, 'not_found', 'No such account.');
  await db.update(user).set({ deletedAt: now, updatedAt: now }).where(eq(user.id, userId));
  await db.delete(session).where(eq(session.userId, userId));
  await db.update(userDevice).set({ removedAt: now }).where(and(eq(userDevice.userId, userId), isNull(userDevice.removedAt))); // no more notices (ADR 0043)
  await record(db, 'user', userId, 'user.deleted', `user:${userId}`, { restoreUntil: restoreUntil(now) });
  await refreshRatingsOf(db, userId); // their reviews leave the public list and ratings now (ADR 0025)
  return { deleted: true, restoreUntil: restoreUntil(now) };
}

const restoreUntil = (d: Date) => new Date(d.getTime() + RESTORE_DAYS * 864e5).toISOString();

/** Called when a deleted account signs in again: within 30 days it comes back, later it is gone. */
export async function restoreOnSignIn(db: Db, userId: string, now = new Date()) {
  const [u] = await db.select({ deletedAt: user.deletedAt }).from(user).where(eq(user.id, userId));
  if (!u?.deletedAt) return true;
  if (now.getTime() - u.deletedAt.getTime() > RESTORE_DAYS * 864e5) return false;
  await db.update(user).set({ deletedAt: null, updatedAt: now }).where(eq(user.id, userId));
  await record(db, 'user', userId, 'user.restored', `user:${userId}`, {});
  await refreshRatingsOf(db, userId);
  return true;
}

async function refreshRatingsOf(db: Db, userId: string) {
  const rows = await db.selectDistinct({ p: review.providerId }).from(review).where(eq(review.customerId, userId));
  for (const r of rows) await refreshRating(db, r.p);
}

/** Wipes the personal details of accounts deleted more than 30 days ago. Bookings keep only what accounting needs. */
export async function purgeDeleted(db: Db, now = new Date()) {
  const cut = new Date(now.getTime() - RESTORE_DAYS * 864e5);
  const old = await db
    .select({ id: user.id })
    .from(user)
    .where(and(isNotNull(user.deletedAt), lt(user.deletedAt, cut), notLike(user.email, 'deleted-%')));
  const ids = old.map((o) => o.id);
  if (!ids.length) return { wiped: 0 };
  for (const id of ids) {
    await db
      .update(user)
      .set({ name: 'Deleted account', email: `deleted-${id}@deleted.farvay.invalid`, image: null, country: null, updatedAt: now })
      .where(eq(user.id, id));
    await record(db, 'user', id, 'user.wiped', 'system', {});
  }
  await db.delete(account).where(inArray(account.userId, ids));
  await db.delete(userDevice).where(inArray(userDevice.userId, ids)); // push tokens are personal data
  await db.update(booking).set({ passengerName: null, passengerPhone: null }).where(inArray(booking.customerId, ids));
  // Service texts: the words go (they name the driver and the trip); the kind and time stay for the record.
  const theirRides = db.select({ id: booking.id }).from(booking).where(inArray(booking.customerId, ids));
  await db.update(serviceText).set({ text: '', toEnding: '' }).where(inArray(serviceText.bookingId, theirRides));
  await db.update(review).set({ text: '' }).where(inArray(review.customerId, ids)); // the stars stay, the words go
  await purgeCommunity(db, ids); // Community: posts, photos, comments, follows and the profile go (ADR 0041)
  // Ride chat (ADR 0042): both sides' words on their bookings go; who wrote and when stay.
  await db.update(bookingMessage).set({ text: '' }).where(inArray(bookingMessage.bookingId, theirRides));
  // Support cases: the reason and wish codes stay for the record; every message's words go (the team's answers may quote them).
  const theirCases = db.select({ id: supportCase.id }).from(supportCase).where(inArray(supportCase.customerId, ids));
  await db.update(supportMessage).set({ text: '' }).where(inArray(supportMessage.caseId, theirCases));
  await db.update(hotelBooking).set({ guestName: 'Deleted', guestPhone: null, guestEmail: null }).where(inArray(hotelBooking.customerId, ids));
  await db.update(ticketOrder).set({ guestName: 'Deleted', guestPhone: null, guestEmail: null }).where(inArray(ticketOrder.customerId, ids));
  await db.update(tourBooking).set({ guestName: 'Deleted', guestEmail: null, place: null, note: null }).where(inArray(tourBooking.customerId, ids));
  // Request notes are the traveller's own words (a planner day out names what they want to see): they go too.
  await db.update(transferRequest).set({ note: null }).where(inArray(transferRequest.customerId, ids));
  for (const t of await db.select({ id: trip.id, plan: trip.plan }).from(trip).where(inArray(trip.customerId, ids))) {
    const plan = t.plan as { dayTrips?: { what?: string }[] };
    await db
      .update(trip)
      .set({ plan: { ...plan, dayTrips: (plan.dayTrips ?? []).map((d) => ({ ...d, what: '' })) } })
      .where(eq(trip.id, t.id));
  }
  return { wiped: ids.length };
}
