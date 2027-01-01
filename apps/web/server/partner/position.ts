import { and, eq, inArray, lt } from 'drizzle-orm';
import { z } from 'zod';
import { PLACE_POINT, placeId } from '@/lib/transfers';
import type { Db } from '../db';
import { booking, offer, ride, ridePosition } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { onlyOwnRide } from './driver';
import type { Partner } from './service';

/*
 * The driver's position for the traveller (ADR 0021), until a maps account exists: the driver's phone sends where it
 * is while the ride is on the way or at the door; the traveller sees how far away the driver is and when it was last
 * seen. Only the newest reading is kept, and it is deleted at pickup. Routes, traffic and an arrival time need the
 * Google Maps key (keys-needed.md).
 */
export const PositionInput = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100_000),
  })
  .strict();

const SHARING = ['on_way', 'arrived'];
const FRESH_MS = 3 * 60_000;
const MIN_GAP_MS = 4_000;

export async function sendPosition(db: Db, p: Partner, bookingId: string, input: z.infer<typeof PositionInput>) {
  await onlyOwnRide(db, p, bookingId); // a driver's own sign-in shares only on their own rides (ADR 0042)
  const [row] = await db
    .select({ step: ride.step, status: booking.status })
    .from(ride)
    .innerJoin(booking, eq(booking.id, ride.bookingId))
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .where(and(eq(ride.bookingId, bookingId), eq(ride.providerId, p.company.id), eq(offer.providerId, p.company.id)));
  if (!row) throw notFound('booking');
  if (!SHARING.includes(row.step) || row.status !== 'paid') throw new ApiError(409, 'not_sharing_now', 'The position is shared only between "on the way" and pickup.');
  const now = new Date();
  const [last] = await db.select({ at: ridePosition.at }).from(ridePosition).where(eq(ridePosition.bookingId, bookingId));
  if (last && now.getTime() - last.at.getTime() < MIN_GAP_MS) return { kept: false };
  const v = { lat: Math.round(input.lat * 1e5) / 1e5, lng: Math.round(input.lng * 1e5) / 1e5, accuracy: Math.round(input.accuracy), at: now };
  await db.insert(ridePosition).values({ bookingId, ...v }).onConflictDoUpdate({ target: ridePosition.bookingId, set: v });
  return { kept: true };
}

/** Straight-line distance in km (until road distances come from the maps account). */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** What the traveller sees: the driver's position while sharing and fresh, else nothing. */
export async function driverPosition(db: Db, bookingId: string, step: string, status: string, pickup?: string) {
  if (status !== 'paid' || !SHARING.includes(step)) return null;
  const [p] = await db.select().from(ridePosition).where(eq(ridePosition.bookingId, bookingId));
  if (!p || Date.now() - p.at.getTime() > FRESH_MS) return null;
  const point = pickup ? PLACE_POINT[placeId(pickup) ?? ''] : undefined;
  return {
    lat: p.lat,
    lng: p.lng,
    accuracy: p.accuracy,
    at: p.at.toISOString(),
    // straight line to the pickup place, when it is a known place; road distance and arrival time need the maps account
    kmAway: point ? Math.round(kmBetween(p, point) * 10) / 10 : null,
  };
}

/** Backstop for rides that end some other way (no-show, left at "arrived", support cancels): drop readings over an hour old. */
export async function sweepPositions(db: Db) {
  const gone = await db.delete(ridePosition).where(lt(ridePosition.at, new Date(Date.now() - 60 * 60_000))).returning({ id: ridePosition.bookingId });
  return gone.length;
}

/** Pickup or the end of the ride: the position goes. */
export async function forgetPosition(db: Db, bookingIds: string[]) {
  if (bookingIds.length) await db.delete(ridePosition).where(inArray(ridePosition.bookingId, bookingIds));
}
