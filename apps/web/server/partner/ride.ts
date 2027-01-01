import { randomInt } from 'node:crypto';
import { and, eq, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { booking, offer, partnerCar, partnerDriver, ride, transferRequest } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { onlyOwnRide } from './driver';
import { rideText } from '../sms';
import { driverPosition, forgetPosition } from './position';
import { office } from './fleet';
import { LEVEL_YEAR, type Partner } from './service';
import { findRoad } from '@/lib/transfers';

/*
 * Ride day (ADR 0009): the company gives a paid booking to one of its drivers and cars, then the driver's phone page
 * moves the ride on: on the way, at the door, on board (with the traveller's 4-digit code), done.
 */

export const STEPS = ['assigned', 'on_way', 'arrived', 'on_board', 'done'] as const;
export type Step = (typeof STEPS)[number];
const RANK: Record<string, number> = { economy: 1, comfort: 2, premium: 3 };
/** Wrong codes before the ride stops taking codes and support takes over. */
const MAX_PIN_TRIES = 5;

export const AssignInput = z
  .object({
    carId: z.string().min(1).max(64),
    driverId: z.string().min(1).max(64),
    /** The office has seen that the driver or car has another ride close to this one, and gives it anyway. */
    anyway: z.boolean().optional(),
  })
  .strict();

/** Minutes a ride takes: the road's time, or an hour when the road is not known, plus half an hour to get to the next one. */
const busyMinutes = (r: Pick<typeof transferRequest.$inferSelect, 'fromPlace' | 'toPlace' | 'kind' | 'hours'>) =>
  (r.kind === 'hourly' ? (r.hours ?? 1) * 60 : (findRoad(r.fromPlace, r.toPlace)?.minutes ?? 60)) + 30;
export const StepInput = z
  .object({ step: z.enum(['on_way', 'arrived', 'on_board', 'done']), pin: z.string().regex(/^\d{4}$/).optional() })
  .strict();

/** The company's own paid booking, locked for the change. Anyone else's booking is 404. */
async function ownBooking(tx: Db, p: Partner, bookingId: string) {
  const [row] = await tx
    .select({ b: booking, o: offer, r: transferRequest })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(and(eq(booking.id, bookingId), eq(offer.providerId, p.company.id)))
    .for('update', { of: booking });
  if (!row) throw notFound('booking');
  return row;
}

export async function assignRide(db: Db, p: Partner, bookingId: string, input: z.infer<typeof AssignInput>) {
  office(p);
  const out = await db.transaction(async (tx) => {
    const { b, o, r } = await ownBooking(tx as unknown as Db, p, bookingId);
    if (b.status !== 'paid') throw new ApiError(409, 'booking_not_active', `This booking is ${b.status}.`);
    if (o.auto && r.luggage && !b.luggageConfirmedAt)
      throw new ApiError(409, 'luggage_not_confirmed', 'Say first that the stated bags fit the car.');
    const [current] = await tx.select().from(ride).where(eq(ride.bookingId, b.id));
    if (current && current.step !== 'assigned') throw new ApiError(409, 'ride_started', 'The driver is already on the way. Call Ride2Room support to change it.');

    // The car and driver rows are locked, so two offices giving two rides to the same driver at once are checked one by one.
    const [car] = await tx.select().from(partnerCar).where(and(eq(partnerCar.id, input.carId), eq(partnerCar.providerId, p.company.id))).for('update');
    if (!car || car.status === 'removed') throw notFound('car');
    if (car.status !== 'ready') throw new ApiError(422, 'car_not_ready', 'This car is still waiting for its check.');
    if (car.car !== r.car) throw new ApiError(422, 'wrong_car_type', `The traveller asked for a ${r.car}.`);
    if ((RANK[car.level] ?? 0) < (RANK[r.level] ?? 9) || car.year < (LEVEL_YEAR[r.level] ?? 2018))
      throw new ApiError(422, 'car_below_level', `The traveller asked for ${r.level} or better.`);
    if (car.seats < r.people) throw new ApiError(422, 'too_few_seats', `This car takes ${car.seats} people; ${r.people} are coming.`);
    const [driver] = await tx
      .select()
      .from(partnerDriver)
      .where(and(eq(partnerDriver.id, input.driverId), eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active')))
      .for('update');
    if (!driver) throw notFound('driver');

    // The same driver or car on another paid ride that overlaps this one: the office is told, and may give it anyway.
    if (!input.anyway) {
      const others = await tx
        .select({ ref: booking.ref, r: transferRequest, carId: ride.carId, driverId: ride.driverId })
        .from(ride)
        .innerJoin(booking, eq(booking.id, ride.bookingId))
        .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
        .where(and(eq(ride.providerId, p.company.id), ne(ride.bookingId, b.id), ne(ride.step, 'done'), eq(booking.status, 'paid')));
      // A return trip is busy twice: from the pickup and from the return time, each for the road's minutes.
      const windows = (q: typeof r) => {
        const m = busyMinutes(q) * 6e4;
        return [q.pickupAt, ...(q.returnAt ? [q.returnAt] : [])].map((d) => [d.getTime(), d.getTime() + m] as const);
      };
      const mine = windows(r);
      const clash = others.find(
        (x) => (x.driverId === driver.id || x.carId === car.id) && windows(x.r).some(([a, b]) => mine.some(([c, d]) => c < b && a < d)),
      );
      if (clash)
        throw new ApiError(
          409,
          clash.driverId === driver.id ? 'driver_busy' : 'car_busy',
          `${clash.driverId === driver.id ? driver.name : car.model} already has ride ${clash.ref} at that time. Choose another, or give it anyway.`,
        );
    }

    const now = new Date();
    if (current) await tx.update(ride).set({ carId: car.id, driverId: driver.id, updatedAt: now }).where(eq(ride.bookingId, b.id));
    else
      await tx.insert(ride).values({
        bookingId: b.id,
        providerId: p.company.id,
        carId: car.id,
        driverId: driver.id,
        step: 'assigned',
        pin: String(randomInt(0, 10000)).padStart(4, '0'),
        updatedAt: now,
      });
    await record(tx, 'booking', b.id, current ? 'booking.ride_reassigned' : 'booking.ride_assigned', `user:${p.userId}`, { carId: car.id, driverId: driver.id, anyway: !!input.anyway });
    return { bookingId: b.id, step: 'assigned' as Step, carId: car.id, driverId: driver.id, first: !current };
  });
  // The traveller gets one text with the driver and car the first time (ADR 0020); a change of driver shows on the trip page.
  if (out.first) await rideText(db, out.bookingId, 'ride_assigned');
  return { bookingId: out.bookingId, step: out.step, carId: out.carId, driverId: out.driverId };
}

/** The driver's page moves the ride one step on. Anyone on the company may do it (the driver's own login too). */
export async function moveRide(db: Db, p: Partner, bookingId: string, input: z.infer<typeof StepInput>) {
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'Rides are for transfer companies.');
  await onlyOwnRide(db, p, bookingId); // a driver's own sign-in moves only their own rides (ADR 0042)
  const codeOk = input.step === 'on_board' ? await checkCode(db, p, bookingId, input.pin) : false;
  const out = await db.transaction(async (tx) => {
    const { b, r } = await ownBooking(tx as unknown as Db, p, bookingId);
    const [rd] = await tx.select().from(ride).where(eq(ride.bookingId, b.id)).for('update');
    if (!rd) throw new ApiError(409, 'no_driver_yet', 'Give the ride to a driver first.');
    const at = STEPS.indexOf(rd.step as Step);
    const to = STEPS.indexOf(input.step);
    if (to === at) return { bookingId: b.id, step: rd.step as Step };
    if (to !== at + 1) throw new ApiError(409, 'wrong_step', `The ride is at "${rd.step}"; the next step is "${STEPS[at + 1] ?? 'none'}".`);
    if (b.status !== 'paid') throw new ApiError(409, 'booking_not_active', `This booking is ${b.status}.`);
    // The code was checked while the driver was at the door; if not (the ride got there in the meantime), ask again.
    if (input.step === 'on_board' && !codeOk) throw new ApiError(409, 'wrong_step', 'Say "I am here" first, then type the code again.');
    const now = new Date();
    // A return trip has two legs (ADR 0024): the first "done" starts the way back with a fresh code, and the booking
    // stays active; only the way back's "done" completes it.
    if (input.step === 'done' && r.returnAt && rd.leg === 1) {
      const pin = String(randomInt(0, 10000)).padStart(4, '0');
      const moved = await tx
        .update(ride)
        .set({ step: 'assigned', leg: 2, pin, pinTries: 0, updatedAt: now })
        .where(and(eq(ride.bookingId, b.id), eq(ride.step, rd.step), eq(ride.leg, 1)))
        .returning({ id: ride.bookingId });
      if (!moved.length) return { bookingId: b.id, step: 'assigned' as Step, leg: 2 }; // two taps at once: the other one moved it
      await record(tx, 'booking', b.id, 'booking.ride_leg_done', `user:${p.userId}`, { leg: 1, returnAt: r.returnAt.toISOString() });
      return { bookingId: b.id, step: 'assigned' as Step, leg: 2, moved: true };
    }
    await tx.update(ride).set({ step: input.step, updatedAt: now }).where(and(eq(ride.bookingId, b.id), eq(ride.step, rd.step)));
    if (input.step === 'done') await tx.update(booking).set({ status: 'completed' }).where(and(eq(booking.id, b.id), eq(booking.status, 'paid')));
    await record(tx, 'booking', b.id, `booking.ride_${input.step}`, `user:${p.userId}`, rd.leg === 2 ? { leg: 2 } : {});
    return { bookingId: b.id, step: input.step as Step, leg: rd.leg, moved: true };
  });
  if ('moved' in out && (out.step === 'on_board' || out.step === 'done' || (out.step === 'assigned' && out.leg === 2))) await forgetPosition(db, [out.bookingId]);
  if ('moved' in out && (out.step === 'on_way' || out.step === 'arrived')) await rideText(db, out.bookingId, out.step === 'on_way' ? 'ride_on_way' : 'ride_arrived');
  return { bookingId: out.bookingId, step: out.step, leg: 'leg' in out ? out.leg : undefined };
}

/**
 * Every try at the traveller's code is counted in one atomic update before the code is compared, so tries sent at the
 * same moment cannot get past the limit. A try is only counted while the driver is at the door.
 */
async function checkCode(db: Db, p: Partner, bookingId: string, pin: string | undefined): Promise<boolean> {
  if (!pin) throw new ApiError(422, 'wrong_code', 'Ask the traveller for their 4-digit code.');
  const [tried] = await db
    .update(ride)
    .set({ pinTries: sql`${ride.pinTries} + 1` })
    .where(and(eq(ride.bookingId, bookingId), eq(ride.providerId, p.company.id), eq(ride.step, 'arrived'), lt(ride.pinTries, MAX_PIN_TRIES)))
    .returning({ pin: ride.pin, tries: ride.pinTries });
  if (!tried) {
    const [rd] = await db.select().from(ride).where(and(eq(ride.bookingId, bookingId), eq(ride.providerId, p.company.id)));
    if (rd && rd.step === 'arrived') throw new ApiError(429, 'too_many_tries', 'Too many wrong codes. Call Ride2Room support.');
    return false; // not this company's, no driver yet, or another step: the step itself says why
  }
  if (tried.pin === pin) return true;
  await record(db, 'booking', bookingId, 'booking.ride_wrong_code', `user:${p.userId}`, { tries: tried.tries });
  throw new ApiError(422, 'wrong_code', tried.tries >= MAX_PIN_TRIES ? 'Too many wrong codes. Call Ride2Room support.' : 'That is not the code. Ask again.');
}

/** What the company sees of its rides (never the code). */
export async function ridesOf(db: Db, providerId: string) {
  const rows = await db.select({ bookingId: ride.bookingId, step: ride.step, carId: ride.carId, driverId: ride.driverId, leg: ride.leg }).from(ride).where(eq(ride.providerId, providerId));
  return new Map(rows.map((r) => [r.bookingId, r]));
}

/** What the traveller sees: the driver's first name, the car and plate, and the code until they are on board. */
export async function travellerRide(db: Db, bookingId: string) {
  const [row] = await db
    .select({ rd: ride, c: partnerCar, d: partnerDriver, from: transferRequest.fromPlace, to: transferRequest.toPlace, back: transferRequest.returnAt, status: booking.status })
    .from(ride)
    .innerJoin(partnerCar, eq(partnerCar.id, ride.carId))
    .innerJoin(partnerDriver, eq(partnerDriver.id, ride.driverId))
    .innerJoin(booking, eq(booking.id, ride.bookingId))
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(eq(ride.bookingId, bookingId));
  if (!row) return null;
  const { rd, c, d, from, to, back, status } = row;
  return {
    step: rd.step as Step,
    /** 2 on the way back of a return trip: the pickup is at the end of the first road, at the return time. */
    leg: rd.leg,
    legs: back ? 2 : 1,
    ...(rd.leg === 2 && back ? { pickupAt: back.toISOString(), pickupFrom: to } : {}),
    driver: d.name.split(/\s+/)[0]!,
    car: { model: c.model, plate: c.plate, type: c.car },
    pin: ['assigned', 'on_way', 'arrived'].includes(rd.step) ? rd.pin : null,
    driverAt: await driverPosition(db, bookingId, rd.step, status, rd.leg === 2 ? to : from),
  };
}
