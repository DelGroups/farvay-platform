import { and, desc, eq, inArray, isNotNull, lt, notLike } from 'drizzle-orm';
import { z } from 'zod';
import { bakuToday, hotelById, nightsOf } from '@/lib/hotels';
import type { Db } from './db';
import { account, booking, event, hotelBooking, priceRequest, session, transferRequest, user } from './db/schema';
import { ApiError } from './errors';
import { record } from './events';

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
  kind: 'transfer' | 'hotel';
  ref: string;
  title: string;
  date: string;
  when: string;
  status: string;
  total: number;
  currency: string;
  tab: 'upcoming' | 'past' | 'cancelled';
  links: { self: string; cancel?: string; page: string };
};

const GONE_TRANSFER = ['cancelled', 'expired'];
const GONE_HOTEL = ['cancelled', 'declined', 'expired'];

function bakuDate(d: Date) {
  return new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);
}

/** Trips in the account: transfers and hotels, split the way the account page shows them. */
export async function trips(db: Db, userId: string, now = new Date()) {
  const today = bakuToday(now);
  const rides = await db
    .select({ b: booking, r: transferRequest })
    .from(booking)
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(eq(booking.customerId, userId))
    .orderBy(desc(transferRequest.pickupAt));
  const stays = await db.select().from(hotelBooking).where(eq(hotelBooking.customerId, userId)).orderBy(desc(hotelBooking.checkIn));
  const open = await db
    .select()
    .from(transferRequest)
    .where(and(eq(transferRequest.customerId, userId), eq(transferRequest.status, 'open')))
    .orderBy(desc(transferRequest.createdAt));

  const list: Trip[] = [
    ...rides.map(({ b, r }): Trip => {
      const date = bakuDate(r.pickupAt);
      const time = new Date(r.pickupAt.getTime() + 4 * 3600e3).toISOString().slice(11, 16);
      return {
        id: b.id,
        kind: 'transfer',
        ref: b.ref,
        title: `${r.fromPlace} to ${r.toPlace}`,
        date,
        when: `${date}, ${time}, ${r.people} ${r.people === 1 ? 'person' : 'people'}`,
        status: b.status,
        total: b.totalMinor / 100,
        currency: b.currency,
        tab: GONE_TRANSFER.includes(b.status) ? 'cancelled' : date < today ? 'past' : 'upcoming',
        links: { self: `/api/v1/bookings/${b.id}`, cancel: `/api/v1/bookings/${b.id}/cancel`, page: '/baku/transfers' },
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
      };
    }),
  ];
  const byDate = (a: Trip, b: Trip) => a.date.localeCompare(b.date);
  return {
    requests: open.map((r) => ({
      id: r.id,
      ref: r.ref,
      title: `${r.fromPlace} to ${r.toPlace}`,
      date: bakuDate(r.pickupAt),
      offersCloseAt: r.offersCloseAt.toISOString(),
      links: { self: `/api/v1/transfers/requests/${r.id}`, offers: `/api/v1/transfers/requests/${r.id}/offers` },
    })),
    upcoming: list.filter((t) => t.tab === 'upcoming').sort(byDate),
    past: list.filter((t) => t.tab === 'past').sort(byDate).reverse(),
    cancelled: list.filter((t) => t.tab === 'cancelled'),
  };
}

/** A copy of everything Farvay keeps about the traveller, as one JSON file. Sign-in secrets are left out. */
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
  await record(db, 'user', userId, 'user.deleted', `user:${userId}`, { restoreUntil: restoreUntil(now) });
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
  return true;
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
  await db.update(booking).set({ passengerName: null, passengerPhone: null }).where(inArray(booking.customerId, ids));
  await db.update(hotelBooking).set({ guestName: 'Deleted', guestPhone: null, guestEmail: null }).where(inArray(hotelBooking.customerId, ids));
  return { wiped: ids.length };
}
