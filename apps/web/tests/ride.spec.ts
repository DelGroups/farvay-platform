import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { booking, event, partnerCar, partnerDriver, partnerMember, provider, ride, ridePosition, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { addCar, addDriver } from '@/server/partner/fleet';
import { sendPosition } from '@/server/partner/position';
import { assignRide, moveRide } from '@/server/partner/ride';
import { myBookings, sendOffer, type Partner } from '@/server/partner/service';
import { cancelBooking, createRequest, getBooking, holdOffer, RequestInput } from '@/server/transfers/service';

// Ride day (part 2), on an in-memory database of its own: the company gives a paid booking to its driver and a ready car
// that fits the request, the driver's page moves the ride on, and "on board" needs the traveller's 4-digit code.
// The traveller sees the driver's first name, car, plate and code; the company never sees the code; nobody else sees anything.
test('a paid ride gets a driver and car, and the driver moves it on with the traveller\'s code', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const co = await mk(`ride-a-${tag}`);
  const p: Partner = { userId: `ra-${tag}`, email: `ra-${tag}@ride.example`, role: 'owner', company: co };
  const other: Partner = { userId: `rb-${tag}`, email: `rb-${tag}@ride.example`, role: 'owner', company: await mk(`ride-b-${tag}`) };
  const rider = `rider-${tag}`;
  const stranger = `stranger-${tag}`;
  for (const id of [p.userId, rider, stranger]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });

  // A paid booking for a comfort sedan, three people.
  const at = Date.now() + 2 * 864e5;
  const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(at).toISOString(), car: 'sedan', level: 'comfort', people: 3 }));
  const of = await sendOffer(db, p, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
  const held = await holdOffer(db, rider, of.id, { passengerName: 'Rider', passengerPhone: '+994 50 123 45 67' });

  // The cars and driver: only a ready car of the right type and level, with enough seats, can take it.
  const ready = async (c: { id: string }) => db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, c.id));
  const camry = await addCar(db, p, { model: 'Toyota Camry, white', plate: '99-CD-518', year: 2022, car: 'sedan', level: 'comfort' });
  const corolla = await addCar(db, p, { model: 'Toyota Corolla', plate: '10-AB-204', year: 2020, car: 'sedan', level: 'economy' });
  const vito = await addCar(db, p, { model: 'Mercedes-Benz Vito', plate: '77-EF-090', year: 2022, car: 'van', level: 'comfort' });
  const elvin = await addDriver(db, p, { name: 'Elvin Mammadov', about: '' });
  const theirs = await addDriver(db, other, { name: 'Other', about: '' });

  await expect(assignRide(db, p, held.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ status: 409, code: 'booking_not_active' }); // not paid yet
  await settlePayment(db, (await startPayment(db, rider, held.id, `k-${tag}`)).id, 'succeeded');
  await expect(assignRide(db, p, held.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ code: 'car_not_ready' });
  await Promise.all([ready(camry), ready(corolla), ready(vito)]);
  await expect(assignRide(db, p, held.id, { carId: corolla.id, driverId: elvin.id })).rejects.toMatchObject({ code: 'car_below_level' });
  await expect(assignRide(db, p, held.id, { carId: vito.id, driverId: elvin.id })).rejects.toMatchObject({ code: 'wrong_car_type' });
  await expect(assignRide(db, p, held.id, { carId: camry.id, driverId: theirs.id })).rejects.toMatchObject({ status: 404 });
  await expect(assignRide(db, { ...p, role: 'driver' }, held.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ status: 403 });
  await expect(assignRide(db, other, held.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ status: 404 });
  await expect(moveRide(db, p, held.id, { step: 'on_way' })).rejects.toMatchObject({ code: 'no_driver_yet' });

  expect(await assignRide(db, p, held.id, { carId: camry.id, driverId: elvin.id })).toMatchObject({ step: 'assigned' });
  const { pin } = (await db.select({ pin: ride.pin }).from(ride).where(eq(ride.bookingId, held.id)))[0]!;
  expect(pin).toMatch(/^\d{4}$/);

  // A second paid ride 30 minutes later: the same driver or car is busy (the road takes 30 minutes, plus 30 to move on).
  const req2 = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(at + 30 * 6e4).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const held2 = await holdOffer(db, rider, (await sendOffer(db, p, req2.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false })).id, { passengerName: 'Rider', passengerPhone: '+994 50 123 45 67' });
  await settlePayment(db, (await startPayment(db, rider, held2.id, `k2-${tag}`)).id, 'succeeded');
  const nigar = await addDriver(db, p, { name: 'Nigar Aliyeva', about: '' });
  await expect(assignRide(db, p, held2.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ status: 409, code: 'driver_busy' });
  await expect(assignRide(db, p, held2.id, { carId: camry.id, driverId: nigar.id })).rejects.toMatchObject({ status: 409, code: 'car_busy' });
  expect(await assignRide(db, p, held2.id, { carId: camry.id, driverId: elvin.id, anyway: true })).toMatchObject({ step: 'assigned' });
  // A return trip a day earlier whose way back lands on Elvin's ride: the return time is busy too.
  const req3 = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(at - 864e5).toISOString(), returnAt: new Date(at + 10 * 6e4).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const held3 = await holdOffer(db, rider, (await sendOffer(db, p, req3.id, { total: 80, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false })).id, { passengerName: 'Rider', passengerPhone: '+994 50 123 45 67' });
  await settlePayment(db, (await startPayment(db, rider, held3.id, `k3-${tag}`)).id, 'succeeded');
  await expect(assignRide(db, p, held3.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ status: 409, code: 'driver_busy' });

  // The traveller sees the first name, car, plate and code; another person gets 404; the company never gets the code.
  const seen = await getBooking(db, rider, held.id);
  expect(seen.ride).toEqual({ step: 'assigned', driver: 'Elvin', car: { model: 'Toyota Camry, white', plate: '99-CD-518', type: 'sedan' }, leg: 1, legs: 1, pin, driverAt: null });
  await expect(getBooking(db, stranger, held.id)).rejects.toMatchObject({ status: 404 });
  const mine = (await myBookings(db, p)).find((b) => b.id === held.id)!;
  expect(mine.driveBy).toEqual({ step: 'assigned', carId: camry.id, driverId: elvin.id, leg: 1 });
  expect(JSON.stringify(mine)).not.toContain(pin);

  // The driver's page: one step at a time; a driver login may do it; another company may not.
  await expect(moveRide(db, p, held.id, { step: 'arrived' })).rejects.toMatchObject({ code: 'wrong_step' });
  await expect(moveRide(db, other, held.id, { step: 'on_way' })).rejects.toMatchObject({ status: 404 });
  // A driver sign-in moves only rides given to its own driver row; without a linked row it is refused.
  await expect(moveRide(db, { ...p, role: 'driver' }, held.id, { step: 'on_way' })).rejects.toMatchObject({ status: 403, code: 'no_driver_profile' });
  const memberId = `m-elvin-${tag}`;
  await db.insert(partnerMember).values({ id: memberId, providerId: co.id, email: `elvin-${tag}@ride.example`, role: 'driver', name: 'Elvin', addedBy: 'system' });
  await db.update(partnerDriver).set({ memberId }).where(eq(partnerDriver.id, elvin.id));
  const driver: Partner = { ...p, role: 'driver', memberId };
  const here = { lat: 40.4093, lng: 49.8671, accuracy: 12 };
  await expect(sendPosition(db, driver, held.id, here)).rejects.toMatchObject({ code: 'not_sharing_now' }); // not on the way yet
  expect(await moveRide(db, driver, held.id, { step: 'on_way' })).toMatchObject({ step: 'on_way' });
  // On the way: the driver's phone says where it is; the traveller sees how far away (straight line to the airport).
  await expect(sendPosition(db, other, held.id, here)).rejects.toMatchObject({ status: 404 });
  expect(await sendPosition(db, driver, held.id, here)).toEqual({ kept: true });
  expect(await sendPosition(db, driver, held.id, { ...here, lat: 40.41 })).toEqual({ kept: false }); // a few seconds later: not kept
  const seenNow = (await getBooking(db, rider, held.id)).ride!.driverAt!;
  expect(seenNow).toMatchObject({ lat: 40.4093, lng: 49.8671 });
  expect(seenNow.kmAway).toBeGreaterThan(10);
  expect(seenNow.kmAway).toBeLessThan(20);
  expect(await moveRide(db, driver, held.id, { step: 'on_way' })).toMatchObject({ step: 'on_way' }); // the same again is fine
  await expect(assignRide(db, p, held.id, { carId: camry.id, driverId: elvin.id })).rejects.toMatchObject({ code: 'ride_started' });
  // "On board" sent before the driver is at the door never counts, even if "at the door" lands at the same moment.
  await expect(moveRide(db, driver, held.id, { step: 'on_board', pin })).rejects.toMatchObject({ status: 409 });
  const raced = await Promise.allSettled([moveRide(db, driver, held.id, { step: 'on_board', pin: '9999' === pin ? '8888' : '9999' }), moveRide(db, driver, held.id, { step: 'arrived' })]);
  expect(raced[1].status).toBe('fulfilled');
  expect((await db.select({ s: ride.step }).from(ride).where(eq(ride.bookingId, held.id)))[0]!.s).toBe('arrived');

  // On board only with the traveller's code; after five wrong codes support takes over.
  const wrong = pin === '0000' ? '1111' : '0000';
  await expect(moveRide(db, driver, held.id, { step: 'on_board' })).rejects.toMatchObject({ code: 'wrong_code' });
  await expect(moveRide(db, driver, held.id, { step: 'on_board', pin: wrong })).rejects.toMatchObject({ code: 'wrong_code' });
  expect(await moveRide(db, driver, held.id, { step: 'on_board', pin })).toMatchObject({ step: 'on_board' });
  expect((await getBooking(db, rider, held.id)).ride!.pin).toBeNull();
  // On board: the position is gone, and no trail is kept.
  expect((await getBooking(db, rider, held.id)).ride!.driverAt).toBeNull();
  expect(await db.select().from(ridePosition).where(eq(ridePosition.bookingId, held.id))).toHaveLength(0);
  await expect(cancelBooking(db, rider, held.id)).rejects.toMatchObject({ status: 409, code: 'ride_under_way' });
  expect(await moveRide(db, driver, held.id, { step: 'done' })).toMatchObject({ step: 'done' });
  expect((await db.select({ s: booking.status }).from(booking).where(eq(booking.id, held.id)))[0]!.s).toBe('completed');

  const types = (await db.select().from(event).where(eq(event.entityId, held.id))).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(['booking.ride_assigned', 'booking.ride_on_way', 'booking.ride_arrived', 'booking.ride_wrong_code', 'booking.ride_on_board', 'booking.ride_done']));
});

test('five wrong codes stop the ride taking codes, even sent at the same moment', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}-t`;
  await db.insert(provider).values({ id: `ride-t-${tag}`, name: 'Tries (sample)', service: 'transfer', sample: true });
  const co = (await db.select().from(provider).where(eq(provider.id, `ride-t-${tag}`)))[0]!;
  const p: Partner = { userId: `rt-${tag}`, email: `rt-${tag}@ride.example`, role: 'owner', company: co };
  const rider = `rider-${tag}`;
  for (const id of [p.userId, rider]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 2 * 864e5).toISOString(), car: 'van', level: 'comfort', people: 6 }));
  const of = await sendOffer(db, p, req.id, { total: 60, carModel: 'Mercedes-Benz Vito', carYear: 2022, payOnSite: false });
  const held = await holdOffer(db, rider, of.id, { passengerName: 'Rider', passengerPhone: '+994 50 123 45 67' });
  await settlePayment(db, (await startPayment(db, rider, held.id, `k-${tag}`)).id, 'succeeded');
  const vito = await addCar(db, p, { model: 'Mercedes-Benz Vito', plate: '77-EF-091', year: 2022, car: 'van', level: 'comfort' });
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, vito.id));
  const d = await addDriver(db, p, { name: 'Rauf', about: '' });
  await assignRide(db, p, held.id, { carId: vito.id, driverId: d.id });
  await moveRide(db, p, held.id, { step: 'on_way' });
  await moveRide(db, p, held.id, { step: 'arrived' });
  const { pin } = (await db.select({ pin: ride.pin }).from(ride).where(eq(ride.bookingId, held.id)))[0]!;
  const wrong = pin === '0000' ? '1111' : '0000';
  // Twenty wrong codes at the same moment: only five are counted, and then even the right code is refused.
  const all = await Promise.allSettled(Array.from({ length: 20 }, () => moveRide(db, p, held.id, { step: 'on_board', pin: wrong })));
  const codes = all.map((r) => (r.status === 'rejected' ? (r.reason as { code: string }).code : 'ok'));
  expect(codes.filter((c) => c === 'wrong_code')).toHaveLength(5);
  expect(codes.filter((c) => c !== 'wrong_code' && c !== 'too_many_tries')).toEqual([]);
  expect((await db.select({ n: ride.pinTries }).from(ride).where(eq(ride.bookingId, held.id)))[0]!.n).toBe(5);
  await expect(moveRide(db, p, held.id, { step: 'on_board', pin })).rejects.toMatchObject({ status: 429, code: 'too_many_tries' });
});
