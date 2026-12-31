import { eq } from 'drizzle-orm';
import { hotelById } from '@/lib/hotels';
import { ROADS, price, type CarType } from '@/lib/transfers';
import type { Db } from '../db';
import { booking, hotelBooking, offer, transferRequest } from '../db/schema';
import { SAMPLE_TRANSFER_COMPANIES } from '../db/seed';
import { ApiError } from '../errors';
import { record } from '../events';
import { newId, newRef } from '../ids';
import { getSetting } from '../settings';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/*
 * The airport car added to a hotel stay (ADR 0015). The approved hotel page sells it at the fixed airport price:
 * a car for up to 3 people, a van for up to 7. It is paid together with the stay. Once the stay is confirmed, it
 * becomes a normal ride for a transfer company (request, offer, booking), so the company's panel, the driver's steps
 * and the traveller's trip page all work as for any ride. Its time follows the flight the guest gave.
 */

const ROAD = ROADS.find((r) => r.id === 'gyd-city-centre')!;
export const FLIGHT = /^[A-Z0-9]{2}\s?\d{1,4}[A-Z]?$/i;

/** The car the stay needs and its price: as the approved page shows it (more than 3 people: a van). */
export function airportCar(people: number): { car: CarType; minor: number } {
  if (people > 7) throw new ApiError(422, 'too_many_for_car', 'The airport car takes up to 7 people. Book a transfer for a bigger group.');
  const car: CarType = people > 3 ? 'van' : 'sedan';
  return { car, minor: price(ROAD, car, 'economy')! * 100 };
}

/** Midday on the arrival day, Baku time: a placeholder the flight's landing time replaces. */
const arrivalDay = (checkIn: string) => new Date(`${checkIn}T12:00:00+04:00`);

/** The car may be cancelled for free until this many hours before the arrival day starts (the transfer rule). */
export async function carFreeUntil(db: Db | Tx, checkIn: string) {
  const hours = await getSetting<number>(db as Db, 'transfer.free_cancel_hours');
  return new Date(new Date(`${checkIn}T00:00:00+04:00`).getTime() - hours * 3600_000);
}

/** Books the ride for a confirmed stay that has a car, once. Runs inside the transaction that confirms the stay. */
export async function bookHotelRide(tx: Tx, b: typeof hotelBooking.$inferSelect, now = new Date()) {
  if (!b.car || b.rideBookingId) return null;
  const h = hotelById(b.hotelId);
  const people = b.adults + b.childAges.length;
  const c = SAMPLE_TRANSFER_COMPANIES[0]!; // the fixed-price company, as for fixed-price rides (sample until real companies)
  const freeWait = await getSetting<number>(tx as unknown as Db, 'transfer.free_wait_minutes.airport');
  const pickupAt = arrivalDay(b.checkIn);
  const requestId = newId();
  await tx.insert(transferRequest).values({
    id: requestId,
    ref: newRef('FR'),
    customerId: b.customerId,
    fromPlace: 'Baku airport',
    toPlace: h?.name ?? b.hotelId,
    pickupAt,
    car: b.car,
    level: 'economy',
    people,
    bags: 0,
    luggage: null,
    childSeats: { baby: 0, toddler: 0, booster: 0 },
    needs: [],
    flight: b.flight,
    note: `With hotel booking ${b.ref}. The time follows flight ${b.flight}.`,
    offersCloseAt: now,
    status: 'booked',
  });
  await record(tx, 'request', requestId, 'request.created', 'system', { mode: 'hotel_car', hotelBookingId: b.id });
  const offerId = newId();
  await tx.insert(offer).values({
    id: offerId,
    requestId,
    providerId: c.id,
    totalMinor: b.carMinor,
    currency: 'AZN',
    carModel: c.car[b.car as CarType],
    carYear: 2019,
    freeWaitMinutes: freeWait,
    payOnSite: false,
    freeCancelUntil: await carFreeUntil(tx, b.checkIn),
    visibleAt: now,
    expiresAt: now,
    status: 'taken',
  });
  await record(tx, 'offer', offerId, 'offer.taken', 'system', { totalMinor: b.carMinor, hotelBookingId: b.id });
  const rideId = newId();
  await tx.insert(booking).values({
    id: rideId,
    ref: newRef('FV'),
    customerId: b.customerId,
    requestId,
    offerId,
    totalMinor: b.carMinor,
    currency: 'AZN',
    passengerName: b.guestName,
    passengerPhone: b.guestPhone,
    holdUntil: now,
    status: 'paid',
  });
  // Paid with the stay (its hotel payment carries the money), so no second card payment is made here.
  await record(tx, 'booking', rideId, 'booking.paid', 'system', { paidWith: `hotel_booking:${b.id}`, amountMinor: b.carMinor });
  await tx.update(hotelBooking).set({ rideBookingId: rideId }).where(eq(hotelBooking.id, b.id));
  await record(tx, 'hotel_booking', b.id, 'booking.car_booked', 'system', { rideBookingId: rideId });
  return rideId;
}

/** The stay was cancelled: so is its ride (the money is settled on the stay's payment). */
export async function cancelHotelRide(tx: Tx, rideBookingId: string, by: string) {
  const [r] = await tx.select().from(booking).where(eq(booking.id, rideBookingId)).for('update');
  if (!r || r.status === 'cancelled' || r.status === 'completed') return;
  await tx.update(booking).set({ status: 'cancelled' }).where(eq(booking.id, r.id));
  await tx.update(transferRequest).set({ status: 'cancelled' }).where(eq(transferRequest.id, r.requestId));
  await record(tx, 'booking', r.id, 'booking.cancelled', by, { reason: 'hotel_booking_cancelled' });
}
