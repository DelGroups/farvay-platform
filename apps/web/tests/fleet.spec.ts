import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { autoPrice, event, partnerCar, provider } from '@/server/db/schema';
import { saveAutoRules } from '@/server/partner/auto';
import { addCar, addDriver, fleetOf, removeCar, removeDriver } from '@/server/partner/fleet';
import type { Partner } from '@/server/partner/service';

// A transfer company's own cars and drivers (ride day, part 1), on an in-memory database of its own.
// Only the owner or office staff change them; another company never sees or removes them; a new car waits for its check;
// automatic prices send only the company's ready cars.
test('a company keeps its own cars and drivers, and automatic prices use only its ready cars', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string, service = 'transfer') => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service, sample: true });
    const [co] = await db.select().from(provider).where(eq(provider.id, id));
    return co!;
  };
  const a = await mk(`fleet-a-${tag}`);
  const b = await mk(`fleet-b-${tag}`);
  const hotel = await mk(`fleet-h-${tag}`, 'hotel');
  const owner: Partner = { userId: `oa-${tag}`, email: `oa-${tag}@fleet.example`, role: 'owner', company: a };
  const other: Partner = { userId: `ob-${tag}`, email: `ob-${tag}@fleet.example`, role: 'owner', company: b };

  const camry = { model: 'Toyota Camry, white', plate: '10-AB-123', year: 2023, car: 'sedan' as const, level: 'comfort' as const };
  // A driver, or a company that is not a transfer company, cannot add cars; a car too old for its level is refused.
  await expect(addCar(db, { ...owner, role: 'driver' }, camry)).rejects.toMatchObject({ status: 403, code: 'role_cannot_manage' });
  await expect(addCar(db, { ...owner, company: hotel }, camry)).rejects.toMatchObject({ code: 'not_for_this_service' });
  await expect(addCar(db, owner, { ...camry, level: 'premium', year: 2022 })).rejects.toMatchObject({ status: 422, code: 'car_too_old' });

  // A real company with no listed cars cannot name cars of its own in the automatic-price rules.
  const real = await mk(`fleet-r-${tag}`);
  await db.update(provider).set({ sample: false }).where(eq(provider.id, real.id));
  const realOwner: Partner = { ...owner, userId: `or-${tag}`, company: { ...real, sample: false } };
  const named = { on: true, low: { sedan: 20, suv: 30, van: 38 }, perKm: 1, hours: 'all' as const, cars: [{ car: 'sedan' as const, level: 'comfort' as const, model: 'Made up', year: 2026 }] };
  await expect(saveAutoRules(db, realOwner, named)).rejects.toMatchObject({ status: 422, code: 'no_cars' });
  expect((await saveAutoRules(db, realOwner, { ...named, on: false })).cars).toEqual([]);

  const car = await addCar(db, owner, camry);
  expect(car).toMatchObject({ model: 'Toyota Camry, white', status: 'checking', seats: 4 });
  const van = await addCar(db, { ...owner, role: 'staff' }, { model: 'Mercedes-Benz Vito', plate: '90-VV-900', year: 2021, car: 'van', level: 'comfort' });
  expect(van.seats).toBe(7);
  const driver = await addDriver(db, owner, { name: 'Elvin', about: 'Speaks English' });

  // Another company sees none of them and cannot remove them.
  expect(await fleetOf(db, other)).toEqual({ cars: [], drivers: [] });
  await expect(removeCar(db, other, car.id)).rejects.toMatchObject({ status: 404 });
  await expect(removeDriver(db, other, driver.id)).rejects.toMatchObject({ status: 404 });
  expect((await fleetOf(db, owner)).cars.map((c) => c.id)).toEqual([car.id, van.id]);

  // Every change is kept as an event.
  const evs = await db.select().from(event).where(eq(event.entityId, car.id));
  expect(evs.map((e) => e.type)).toEqual(['car.added']);

  // Automatic prices: a company with cars on the server sends only its ready cars, whatever the page sends.
  const rules = { on: true, low: { sedan: 20, suv: 30, van: 38 }, perKm: 1.2, hours: 'all' as const, cars: [{ car: 'sedan' as const, level: 'premium' as const, model: 'Made up', year: 2026 }] };
  await expect(saveAutoRules(db, owner, rules)).rejects.toMatchObject({ code: 'no_cars' }); // none is ready yet
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, car.id));
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, van.id));
  expect((await saveAutoRules(db, owner, rules)).cars).toEqual([
    { car: 'sedan', level: 'comfort', model: 'Toyota Camry', year: 2023 },
    { car: 'van', level: 'comfort', model: 'Mercedes-Benz Vito', year: 2021 },
  ]);

  // Removing a car takes it out of automatic prices at once; it stays in history.
  await removeCar(db, owner, van.id);
  const [ap] = await db.select().from(autoPrice).where(eq(autoPrice.providerId, a.id));
  expect(ap!.cars).toEqual([{ car: 'sedan', level: 'comfort', model: 'Toyota Camry', year: 2023 }]);
  const synced = await db.select().from(event).where(eq(event.entityId, a.id));
  expect(synced.map((e) => e.type)).toContain('auto_price.cars_synced');
  expect((await fleetOf(db, owner)).cars.map((c) => c.id)).toEqual([car.id]);
  await expect(removeCar(db, owner, van.id)).rejects.toMatchObject({ status: 404 });
  await removeDriver(db, owner, driver.id);
  expect((await fleetOf(db, owner)).drivers).toEqual([]);
});
