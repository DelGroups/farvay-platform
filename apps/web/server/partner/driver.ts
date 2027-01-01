import { and, asc, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { booking, offer, partnerCar, partnerDriver, partnerMember, ride, transferRequest } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import type { Partner } from './service';

/*
 * A driver's own sign-in (ADR 0042). A driver signs in with their own email as a team member with the driver role; the
 * owner or office links that member to one of the company's drivers. Such a sign-in sees and moves only the rides given
 * to that driver. Owners and office staff keep seeing every ride of the company.
 */

export const LinkInput = z.object({ memberId: z.string().min(1).max(60).nullable() }).strict();

/** The company's driver row behind a driver sign-in, or null for owners and office staff. */
export async function myDriverId(db: Db, p: Partner): Promise<string | null> {
  if (p.role !== 'driver') return null;
  if (!p.memberId) throw new ApiError(403, 'no_driver_profile', 'Ask your company to link your sign-in to your driver name.');
  const [d] = await db
    .select({ id: partnerDriver.id })
    .from(partnerDriver)
    .where(and(eq(partnerDriver.memberId, p.memberId), eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active')));
  if (!d) throw new ApiError(403, 'no_driver_profile', 'Ask your company to link your sign-in to your driver name.');
  return d.id;
}

/** A driver sign-in may touch only the rides given to them: anything else is "not found", like another company's. */
export async function onlyOwnRide(db: Db, p: Partner, bookingId: string) {
  if (p.role !== 'driver') return;
  // Not linked yet: the panel has no linking control until its design comes, so such a sign-in keeps what team drivers
  // could always do (move the company's rides from the job page). Once linked, only the driver's own rides.
  const mine = await myDriverId(db, p).catch(() => null);
  if (!mine) return;
  const [rd] = await db
    .select({ id: ride.bookingId })
    .from(ride)
    .where(and(eq(ride.bookingId, bookingId), eq(ride.providerId, p.company.id), eq(ride.driverId, mine)));
  if (!rd) throw notFound('booking');
}

/** The owner or office links a team member with the driver role to one driver of the company (or unlinks with null). */
export async function linkDriver(db: Db, p: Partner, driverId: string, input: z.infer<typeof LinkInput>) {
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'role_cannot_manage', 'Only the owner or office staff can do this.');
  return db.transaction(async (tx) => {
    const [d] = await tx
      .select()
      .from(partnerDriver)
      .where(and(eq(partnerDriver.id, driverId), eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active')))
      .for('update');
    if (!d) throw notFound('driver');
    if (input.memberId) {
      const [m] = await tx
        .select()
        .from(partnerMember)
        .where(and(eq(partnerMember.id, input.memberId), eq(partnerMember.providerId, p.company.id), isNull(partnerMember.removedAt)));
      if (!m) throw notFound('member');
      if (m.role !== 'driver') throw new ApiError(422, 'not_a_driver', 'Give this person the driver role on the team first.');
      const [taken] = await tx
        .select({ id: partnerDriver.id })
        .from(partnerDriver)
        .where(and(eq(partnerDriver.memberId, m.id), eq(partnerDriver.status, 'active')));
      if (taken && taken.id !== d.id) throw new ApiError(409, 'member_linked', 'This sign-in is already linked to another driver.');
    }
    await tx.update(partnerDriver).set({ memberId: input.memberId }).where(eq(partnerDriver.id, d.id));
    await record(tx, 'partner_driver', d.id, input.memberId ? 'partner_driver.linked' : 'partner_driver.unlinked', `user:${p.userId}`, { memberId: input.memberId });
    return { id: d.id, memberId: input.memberId };
  });
}

/**
 * The rides given to this driver: today's and the coming ones, plus those finished in the last day. The traveller's
 * first name only, never their phone or email (calls go through Ride2Room); never the traveller's pick-up code.
 */
export async function driverRides(db: Db, p: Partner, now = new Date()) {
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'Rides are for transfer companies.');
  const mine = await myDriverId(db, p);
  if (!mine) throw new ApiError(403, 'drivers_only', 'This list is for a driver’s own sign-in. The office sees every ride in the panel.');
  const since = new Date(now.getTime() - 24 * 3600e3);
  const rows = await db
    .select({ rd: ride, b: booking, r: transferRequest, c: partnerCar })
    .from(ride)
    .innerJoin(booking, eq(booking.id, ride.bookingId))
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .innerJoin(partnerCar, eq(partnerCar.id, ride.carId))
    .where(
      and(
        eq(ride.driverId, mine),
        eq(ride.providerId, p.company.id),
        eq(offer.providerId, p.company.id),
        or(eq(booking.status, 'paid'), and(eq(booking.status, 'completed'), gt(ride.updatedAt, since))),
      ),
    )
    .orderBy(asc(transferRequest.pickupAt))
    .limit(100);
  return {
    rides: rows.map(({ rd, b, r, c }) => ({
      bookingId: b.id,
      ref: b.ref,
      status: b.status,
      step: rd.step,
      leg: rd.leg,
      kind: r.kind,
      from: r.fromPlace,
      to: r.toPlace,
      stops: r.stops,
      pickupAt: r.pickupAt.toISOString(),
      returnAt: r.returnAt?.toISOString() ?? null,
      hours: r.hours,
      flight: r.flight,
      people: r.people,
      childSeats: r.childSeats,
      luggage: r.luggage,
      note: r.note,
      traveller: (b.passengerName ?? '').trim().split(/\s+/)[0] || 'Traveller',
      car: { id: c.id, model: c.model, plate: c.plate },
      links: { step: `/api/v1/partner/bookings/${b.id}/ride/step`, position: `/api/v1/partner/bookings/${b.id}/ride/position`, messages: `/api/v1/bookings/${b.id}/messages` },
    })),
  };
}

/** Booking ids of the company whose chat this sign-in may read: every one for the office, only their own rides for a driver. */
export async function chatBookingIds(db: Db, p: Partner, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const mine = await myDriverId(db, p);
  if (!mine) return new Set(ids);
  const rows = await db
    .select({ id: ride.bookingId })
    .from(ride)
    .where(and(inArray(ride.bookingId, ids), eq(ride.driverId, mine)))
    .orderBy(desc(ride.updatedAt));
  return new Set(rows.map((r) => r.id));
}
