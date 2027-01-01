import { and, asc, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import { z } from 'zod';
import { PLACE_POINT, placeId } from '@/lib/transfers';
import type { Db } from '../db';
import { booking, driverAtWork, offer, partnerDriver, ride, ridePosition, transferRequest } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { myDriverId, onlyOwnRide } from './driver';
import type { Partner } from './service';
import { inCity } from '@/lib/destinations';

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
  await db.delete(driverAtWork).where(lt(driverAtWork.at, new Date(Date.now() - 60 * 60_000)));
  const gone = await db.delete(ridePosition).where(lt(ridePosition.at, new Date(Date.now() - 60 * 60_000))).returning({ id: ridePosition.bookingId });
  return gone.length;
}

/** Pickup or the end of the ride: the position goes. */
export async function forgetPosition(db: Db, bookingIds: string[]) {
  if (bookingIds.length) await db.delete(ridePosition).where(inArray(ridePosition.bookingId, bookingIds));
}

/*
 * The company's live map (ADR 0047). A driver's own sign-in shares where it is while the driver chooses to be at work
 * (the app's "At work" switch); the owner and office see their own drivers' newest places. Nothing is kept but the
 * newest reading: it stops showing after 10 minutes without news and is deleted after an hour, when the driver stops
 * sharing, or when the company takes the driver off its list. Never shown to travellers or to other drivers.
 */
const AT_WORK_FRESH_MS = 10 * 60_000;

/** The driver's phone, while at work: the newest place, at most one every few seconds. */
export async function shareAtWork(db: Db, p: Partner, input: z.infer<typeof PositionInput>, now = new Date()) {
  const driverId = p.role === 'driver' ? await myDriverId(db, p) : null;
  if (!driverId) throw new ApiError(403, 'drivers_only', 'Only a driver’s own sign-in shares where the driver is.');
  const [last] = await db.select({ at: driverAtWork.at }).from(driverAtWork).where(eq(driverAtWork.driverId, driverId));
  if (last && now.getTime() - last.at.getTime() < MIN_GAP_MS) return { shared: true, at: last.at.toISOString() };
  // About 10 m is enough for a fleet map; the exact place is not kept.
  const v = { lat: Math.round(input.lat * 1e4) / 1e4, lng: Math.round(input.lng * 1e4) / 1e4, accuracy: Math.round(input.accuracy), at: now };
  await db
    .insert(driverAtWork)
    .values({ driverId, providerId: p.company.id, ...v })
    .onConflictDoUpdate({ target: driverAtWork.driverId, set: v });
  return { shared: true, at: now.toISOString() };
}

/** The driver stops work: the place is deleted at once. */
export async function stopSharing(db: Db, p: Partner) {
  const driverId = p.role === 'driver' ? await myDriverId(db, p) : null;
  if (!driverId) throw new ApiError(403, 'drivers_only', 'Only a driver’s own sign-in shares where the driver is.');
  await db.delete(driverAtWork).where(eq(driverAtWork.driverId, driverId));
  return { shared: false };
}

/** A driver taken off the company's list is taken off the map too. */
export async function forgetDriverPosition(db: Db, driverId: string) {
  await db.delete(driverAtWork).where(eq(driverAtWork.driverId, driverId));
}

const hhmm = (d: Date) => inCity(null, d, { hour: '2-digit', minute: '2-digit' });

/** The owner's and office's map: each of their drivers at work, what they are doing now and their next ride. */
export async function companyPositions(db: Db, p: Partner, now = new Date()) {
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'role_cannot_manage', 'Only the owner or office staff see the live map.');
  // The one-hour promise holds without the daily cron: the company's old places go whenever its map is read.
  await db.delete(driverAtWork).where(and(eq(driverAtWork.providerId, p.company.id), lt(driverAtWork.at, new Date(now.getTime() - 60 * 60_000))));
  const rows = await db
    .select({ id: driverAtWork.driverId, lat: driverAtWork.lat, lng: driverAtWork.lng, at: driverAtWork.at })
    .from(driverAtWork)
    .innerJoin(partnerDriver, eq(partnerDriver.id, driverAtWork.driverId))
    .where(
      and(
        eq(driverAtWork.providerId, p.company.id),
        eq(partnerDriver.providerId, p.company.id),
        eq(partnerDriver.status, 'active'),
        gt(driverAtWork.at, new Date(now.getTime() - AT_WORK_FRESH_MS)),
      ),
    );
  if (!rows.length) return { positions: [] };
  // Their rides that are not over: what they do now (the furthest step) and what comes next (the earliest not started).
  const rides = await db
    .select({ driverId: ride.driverId, step: ride.step, pickupAt: transferRequest.pickupAt, from: transferRequest.fromPlace, to: transferRequest.toPlace })
    .from(ride)
    .innerJoin(booking, eq(booking.id, ride.bookingId))
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(
      and(
        eq(ride.providerId, p.company.id),
        inArray(
          ride.driverId,
          rows.map((r) => r.id),
        ),
        ne(ride.step, 'done'),
        eq(booking.status, 'paid'),
      ),
    )
    .orderBy(asc(transferRequest.pickupAt));
  const positions = rows.map((r) => {
    const mine = rides.filter((x) => x.driverId === r.id);
    const now1 = mine.find((x) => x.step === 'on_board') ?? mine.find((x) => x.step === 'on_way' || x.step === 'arrived');
    const state = now1?.step === 'on_board' ? 'ride' : now1 ? 'go' : 'free';
    const next = mine.find((x) => x.step === 'assigned' && x !== now1);
    const ago = Math.max(0, Math.round((now.getTime() - r.at.getTime()) / 60_000));
    const doing = { free: 'Free', go: now1 ? `On the way to ${now1.from}` : '', ride: now1 ? `With travellers, to ${now1.to}` : '' }[state];
    return {
      id: r.id,
      lat: r.lat,
      lng: r.lng,
      state,
      text: `${doing}, ${ago ? `seen ${ago} min ago` : 'seen now'}`,
      next: next ? `Next: ${hhmm(next.pickupAt)}, ${next.from} → ${next.to}` : 'No next ride',
      at: r.at.toISOString(),
    };
  });
  return { positions };
}
