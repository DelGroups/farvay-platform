import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { booking, event, partnerCar, provider, ride, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { addCar, addDriver } from '@/server/partner/fleet';
import { assignRide, moveRide } from '@/server/partner/ride';
import { myBookings, sendOffer, type Partner } from '@/server/partner/service';
import { cancelBooking, createRequest, getBooking, holdOffer, RequestInput } from '@/server/transfers/service';

// A return trip has two legs (ADR 0024): the first "done" starts the way back with a new code; the booking is completed
// only when the way back is done, and the traveller can no longer cancel it alone once the first ride is over.
test('a return trip is two rides: done on the first starts the way back', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `legs-${Date.now()}`;
  await db.insert(provider).values({ id: `co-${tag}`, name: `${tag} (sample)`, service: 'transfer', sample: true });
  const co = (await db.select().from(provider).where(eq(provider.id, `co-${tag}`)))[0]!;
  const p: Partner = { userId: `p-${tag}`, email: `p-${tag}@ride.example`, role: 'owner', company: co };
  const rider = `r-${tag}`;
  for (const id of [p.userId, rider]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });

  const day = (d: number) => new Date(Date.now() + d * 864e5).toISOString();
  const req = await createRequest(
    db,
    rider,
    RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: day(2), returnAt: day(4), car: 'sedan', level: 'comfort', people: 2 }),
  );
  const of = await sendOffer(db, p, req.id, { total: 80, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
  const held = await holdOffer(db, rider, of.id, { passengerName: 'Rider', passengerPhone: '+994 50 123 45 67' });
  await settlePayment(db, (await startPayment(db, rider, held.id, `k-${tag}`)).id, 'succeeded');
  const car = await addCar(db, p, { model: 'Toyota Camry', plate: '90-LG-001', year: 2022, car: 'sedan', level: 'comfort' });
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, car.id));
  const drv = await addDriver(db, p, { name: 'Leyla Aliyeva', about: '' });
  await assignRide(db, p, held.id, { carId: car.id, driverId: drv.id });
  expect((await getBooking(db, rider, held.id)).ride).toMatchObject({ leg: 1, legs: 2, step: 'assigned' });

  const pin1 = (await db.select({ pin: ride.pin }).from(ride).where(eq(ride.bookingId, held.id)))[0]!.pin;
  for (const step of ['on_way', 'arrived'] as const) await moveRide(db, p, held.id, { step });
  await moveRide(db, p, held.id, { step: 'on_board', pin: pin1 });
  // The first ride is done: the way back starts, the booking stays paid, the traveller gets a new code.
  expect(await moveRide(db, p, held.id, { step: 'done' })).toMatchObject({ step: 'assigned', leg: 2 });
  expect((await db.select({ s: booking.status }).from(booking).where(eq(booking.id, held.id)))[0]!.s).toBe('paid');
  const back = (await getBooking(db, rider, held.id)).ride!;
  expect(back).toMatchObject({ leg: 2, legs: 2, step: 'assigned', pickupFrom: 'City centre' });
  expect(Math.abs(Date.parse(back.pickupAt!) - Date.parse(req.returnAt!.toISOString()))).toBeLessThan(1000);
  expect(back.pin).toMatch(/^\d{4}$/);
  expect((await myBookings(db, p)).find((b) => b.id === held.id)!.driveBy).toMatchObject({ step: 'assigned', leg: 2 });
  const types = (await db.select({ t: event.type }).from(event).where(eq(event.entityId, held.id))).map((e) => e.t);
  expect(types).toContain('booking.ride_leg_done');
  expect(types).not.toContain('booking.ride_done');
  // Between the two rides the traveller can't cancel alone: support handles a change to the way back.
  await expect(cancelBooking(db, rider, held.id)).rejects.toMatchObject({ status: 409, code: 'ride_under_way' });

  // The way back: the same steps, the new code; its "done" completes the booking.
  for (const step of ['on_way', 'arrived'] as const) await moveRide(db, p, held.id, { step });
  await expect(moveRide(db, p, held.id, { step: 'on_board', pin: pin1 === back.pin ? String((Number(pin1) + 1) % 10000).padStart(4, '0') : pin1 })).rejects.toMatchObject({ code: 'wrong_code' });
  await moveRide(db, p, held.id, { step: 'on_board', pin: back.pin! });
  expect(await moveRide(db, p, held.id, { step: 'done' })).toMatchObject({ step: 'done', leg: 2 });
  expect((await db.select({ s: booking.status }).from(booking).where(eq(booking.id, held.id)))[0]!.s).toBe('completed');
});
