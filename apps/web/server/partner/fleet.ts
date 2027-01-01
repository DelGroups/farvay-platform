import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { capacityOf, type CapacityTable, type CarType, type Level } from '@/lib/transfers';
import type { Db } from '../db';
import { autoPrice, partnerCar, partnerDriver, type AutoCar } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { getSetting } from '../settings';
import { dropPapers } from './photos';
import { forgetDriverPosition } from './position';
import { LEVEL_YEAR, type Partner } from './service';

/*
 * A transfer company's own cars and drivers (the partner panel's "Cars" and the driver choice on a booking).
 * Owner and office staff manage them; every change is an event. A car gets requests only once it is ready (photos and
 * papers checked). Photo storage needs an account Del has not chosen yet, so a new car waits in "checking" until then.
 * The ready cars are the cars automatic prices may send (ADR 0012).
 */

export const CarInput = z
  .object({
    model: z.string().trim().min(3).max(60),
    plate: z.string().trim().min(3).max(15),
    year: z.number().int().min(2000).max(2100),
    car: z.enum(['sedan', 'suv', 'van']),
    level: z.enum(['economy', 'comfort', 'premium']),
  })
  .strict();

export const DriverInput = z
  .object({
    name: z.string().trim().min(2).max(40),
    about: z.string().trim().max(80).default(''),
  })
  .strict();

export function office(p: Partner) {
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'Cars and drivers are for transfer companies.');
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'role_cannot_manage', 'Only the owner or office staff can change cars and drivers.');
}

const carView = (c: typeof partnerCar.$inferSelect) => ({
  id: c.id,
  model: c.model,
  plate: c.plate,
  year: c.year,
  car: c.car,
  level: c.level,
  seats: c.seats,
  status: c.status,
});
const driverView = (d: typeof partnerDriver.$inferSelect) => ({ id: d.id, name: d.name, about: d.about });

/** The company's cars and drivers (anyone on the company may see them: a driver picks a car too). */
export async function fleetOf(db: Db, p: Partner) {
  const [cars, drivers] = await Promise.all([
    db.select().from(partnerCar).where(and(eq(partnerCar.providerId, p.company.id), ne(partnerCar.status, 'removed'))).orderBy(partnerCar.createdAt),
    db.select().from(partnerDriver).where(and(eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active'))).orderBy(partnerDriver.createdAt),
  ]);
  return { cars: cars.map(carView), drivers: drivers.map(driverView) };
}

/** The ready cars, in the shape automatic prices use. */
export async function readyAutoCars(db: Db, providerId: string): Promise<{ any: boolean; cars: AutoCar[] }> {
  const rows = await db.select().from(partnerCar).where(eq(partnerCar.providerId, providerId));
  return {
    any: rows.length > 0,
    cars: rows.filter((c) => c.status === 'ready').map((c) => ({ car: c.car as CarType, level: c.level as Level, model: c.model.split(',')[0]!.trim(), year: c.year })),
  };
}

/** After the fleet changes, automatic prices send only the cars that are ready now. */
export async function syncAutoCars(db: Db, providerId: string) {
  const { cars } = await readyAutoCars(db, providerId);
  const done = await db.update(autoPrice).set({ cars }).where(eq(autoPrice.providerId, providerId)).returning({ id: autoPrice.providerId });
  if (done.length) await record(db, 'auto_price', providerId, 'auto_price.cars_synced', 'system', { cars });
}

export async function addCar(db: Db, p: Partner, input: z.infer<typeof CarInput>) {
  office(p);
  if (input.year < (LEVEL_YEAR[input.level] ?? 2018))
    throw new ApiError(422, 'car_too_old', `A ${input.level} car must be from ${LEVEL_YEAR[input.level]} or newer.`);
  const cap = await getSetting<CapacityTable>(db, 'transfer.capacity').catch(() => null);
  const seats = (cap && capacityOf(cap, input.car, input.level)?.people) ?? (input.car === 'van' ? 7 : 4);
  const count = (await db.select({ id: partnerCar.id }).from(partnerCar).where(and(eq(partnerCar.providerId, p.company.id), ne(partnerCar.status, 'removed')))).length;
  if (count >= 100) throw new ApiError(422, 'too_many_cars', 'A company can list up to 100 cars.');
  const [row] = await db
    .insert(partnerCar)
    .values({ id: newId(), providerId: p.company.id, ...input, seats, status: 'checking', addedBy: `user:${p.userId}` })
    .returning();
  await record(db, 'partner_car', row!.id, 'car.added', `user:${p.userId}`, { ...input, seats });
  return carView(row!);
}

export async function removeCar(db: Db, p: Partner, id: string) {
  office(p);
  const [row] = await db
    .update(partnerCar)
    .set({ status: 'removed' })
    .where(and(eq(partnerCar.id, id), eq(partnerCar.providerId, p.company.id), ne(partnerCar.status, 'removed')))
    .returning();
  if (!row) throw notFound('car');
  await record(db, 'partner_car', id, 'car.removed', `user:${p.userId}`, {});
  await syncAutoCars(db, p.company.id);
  await dropPapers(db, id);
  return { removed: true };
}

export async function addDriver(db: Db, p: Partner, input: z.infer<typeof DriverInput>) {
  office(p);
  const count = (await db.select({ id: partnerDriver.id }).from(partnerDriver).where(and(eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active')))).length;
  if (count >= 200) throw new ApiError(422, 'too_many_drivers', 'A company can list up to 200 drivers.');
  const [row] = await db.insert(partnerDriver).values({ id: newId(), providerId: p.company.id, ...input, addedBy: `user:${p.userId}` }).returning();
  await record(db, 'partner_driver', row!.id, 'driver.added', `user:${p.userId}`, { ...input });
  return driverView(row!);
}

export async function removeDriver(db: Db, p: Partner, id: string) {
  office(p);
  const [row] = await db
    .update(partnerDriver)
    .set({ status: 'removed' })
    .where(and(eq(partnerDriver.id, id), eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active')))
    .returning();
  if (!row) throw notFound('driver');
  await record(db, 'partner_driver', id, 'driver.removed', `user:${p.userId}`, {});
  await forgetDriverPosition(db, id);
  return { removed: true };
}

