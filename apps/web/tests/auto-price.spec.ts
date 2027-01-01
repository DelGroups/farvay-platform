import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { findRoad } from '@/lib/transfers';
import { getDb } from '@/server/db';
import { autoPrice, offer, provider, setting, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { autoDecision, ruledPrice, saveAutoRules, type AutoInput } from '@/server/partner/auto';
import { confirmLuggage, myBookings, type Partner } from '@/server/partner/service';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// A company's automatic prices (ADR 0012), run on an in-memory database of its own, so that no other test
// sees this company's offers. Luggage: only within the limit of the car it would send, confirmed after booking.
test('automatic prices go out only for requests that fit the rules, and the bags are confirmed after booking', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const coId = `auto-co-${tag}`;
  await db.insert(provider).values({ id: coId, name: 'Auto Cars (sample)', service: 'transfer', sample: true });
  const [company] = await db.select().from(provider).where(eq(provider.id, coId));
  const p: Partner = { userId: `owner-${tag}`, email: `owner-${tag}@auto.example`, role: 'owner', company: company! };
  await db.insert(user).values({ id: p.userId, name: 'Owner', email: p.email, emailVerified: true });
  const rider = `rider-${tag}`;
  await db.insert(user).values({ id: rider, name: 'Rider', email: `${rider}@example.com`, emailVerified: true });

  const rules: AutoInput = {
    on: true,
    low: { sedan: 20, suv: 30, van: 38 },
    perKm: 1.2,
    hours: 'all',
    cars: [
      { car: 'sedan', level: 'comfort', model: 'Toyota Camry', year: 2023 },
      { car: 'van', level: 'comfort', model: 'Mercedes-Benz Vito', year: 2021 },
    ],
  };
  await expect(saveAutoRules(db, p, { ...rules, cars: [] })).rejects.toMatchObject({ status: 422, code: 'no_cars' });
  await expect(saveAutoRules(db, p, { ...rules, cars: [{ car: 'sedan', level: 'premium', model: 'Old', year: 2020 }] })).rejects.toMatchObject({ code: 'car_too_old' });
  await expect(saveAutoRules(db, { ...p, role: 'driver' }, rules)).rejects.toMatchObject({ status: 403 });
  expect(await saveAutoRules(db, p, rules)).toMatchObject({ on: true, perKm: 1.2, cars: rules.cars });

  const pickupAt = new Date(Date.now() + 3 * 864e5).toISOString();
  const ask = (extra: Record<string, unknown>) =>
    createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt, car: 'sedan', level: 'economy', people: 2, ...extra }));
  const mine = async (requestId: string) => (await db.select().from(offer).where(eq(offer.requestId, requestId))).filter((o) => o.providerId === coId);

  // Fits: the kilometres at the company's price, never below its lowest, with the car it would send.
  const km = findRoad('Baku airport', 'City centre')!.km;
  const ok = await ask({ luggage: { cabin: 1, medium: 0, large: 1, xl: 0, special: [{ kind: 'stroller' }] } });
  const [auto] = await mine(ok.id);
  expect(auto).toMatchObject({ auto: true, totalMinor: ruledPrice(rules, 'sedan', km) * 100, carModel: 'Toyota Camry', carYear: 2023, status: 'active' });
  expect(ruledPrice(rules, 'sedan', 10)).toBe(20); // never below
  expect(ruledPrice(rules, 'sedan', 200)).toBe(228); // 5% less above 100 km

  // No automatic price: an item the driver must judge, a need, child seats, a class it has no car for.
  // (Bags above a class's limit are refused for the request itself, and the car it sends is never a smaller class.)
  expect(await mine((await ask({ luggage: { cabin: 1, medium: 0, large: 0, xl: 0, special: [{ kind: 'other', note: 'a cello' }] } })).id)).toEqual([]);
  expect(await mine((await ask({ needs: ['pet'] })).id)).toEqual([]);
  expect(await mine((await ask({ childSeats: { baby: 1, toddler: 0, booster: 0 } })).id)).toEqual([]);
  expect(await mine((await ask({ level: 'premium' })).id)).toEqual([]);
  // Stops, a return trip and hours are priced by a person (ADR 0024).
  expect(await mine((await ask({ stops: [{ at: 'Old City', minutes: 15 }] })).id)).toEqual([]);
  expect(await mine((await ask({ returnAt: new Date(Date.now() + 5 * 864e5).toISOString() })).id)).toEqual([]);
  expect(await mine((await ask({ kind: 'hourly', to: undefined, hours: 4 })).id)).toEqual([]);
  expect(await mine((await ask({ car: 'van', level: 'economy', people: 7, mode: 'fixed' })).id)).toEqual([]); // fixed prices are not offers

  // Hours and the switch.
  const noonBaku = new Date('2027-01-05T08:00:00Z');
  const base = { fromPlace: 'Baku airport', toPlace: 'City centre', car: 'sedan', level: 'economy', people: 1, luggage: null, needs: [], childSeats: { baby: 0, toddler: 0, booster: 0 } };
  const cap = { 'sedan.comfort': { people: 4, points: 8 } };
  expect(autoDecision({ ...rules, hours: 'night' }, base, cap, noonBaku)).toEqual({ skip: 'outside_hours' });
  expect(autoDecision({ ...rules, hours: 'day' }, base, cap, noonBaku)).toMatchObject({ car: { model: 'Toyota Camry' } });
  expect(autoDecision({ ...rules, on: false }, base, cap, noonBaku)).toEqual({ skip: 'off' });

  // Booked and paid: the company confirms the bags it priced without seeing.
  const held = await holdOffer(db, rider, auto!.id, { passengerName: 'Rider', passengerPhone: '+994 50 123 45 67' });
  const pay = await startPayment(db, rider, held.id, `k-${tag}`);
  await settlePayment(db, pay.id, 'succeeded');
  const b1 = (await myBookings(db, p)).find((b) => b.id === held.id)!;
  expect(b1).toMatchObject({ luggageToConfirm: true, luggageConfirmedAt: null });

  const other: Partner = { ...p, company: { ...company!, id: 'demo-partner-elsewhere' } };
  await expect(confirmLuggage(db, other, held.id, { fits: true })).rejects.toMatchObject({ status: 404 });
  expect(await confirmLuggage(db, p, held.id, { fits: false })).toMatchObject({ fits: false });
  expect((await myBookings(db, p)).find((b) => b.id === held.id)).toMatchObject({ luggageToConfirm: true });
  expect(await confirmLuggage(db, { ...p, role: 'driver' }, held.id, { fits: true })).toMatchObject({ fits: true });
  expect((await myBookings(db, p)).find((b) => b.id === held.id)).toMatchObject({ luggageToConfirm: false });
  expect(await confirmLuggage(db, p, held.id, { fits: true })).toMatchObject({ fits: true }); // once is enough

  // Bad saved rules for one company never stop a traveller's request.
  const badId = `auto-bad-${tag}`;
  await db.insert(provider).values({ id: badId, name: 'Broken Rules (sample)', service: 'transfer', sample: true });
  await db.insert(autoPrice).values({ providerId: badId, on: true, lowSedanMinor: 2000, lowSuvMinor: 3000, lowVanMinor: 3800, perKmMinor: 100, hours: 'all', cars: 'not a list' as never, updatedAt: new Date() });
  const still = await ask({});
  expect((await mine(still.id)).length).toBe(1);
  await db.update(autoPrice).set({ on: false }).where(eq(autoPrice.providerId, badId));

  // Ride2Room's own switch: on for real companies too (Del, 2026-12-29); sample_only keeps them out; off stops every company.
  const realId = `auto-real-${tag}`;
  await db.insert(provider).values({ id: realId, name: 'Real Rules Cars', service: 'transfer', sample: false });
  await db.insert(autoPrice).values({ providerId: realId, on: true, lowSedanMinor: 2000, lowSuvMinor: 3000, lowVanMinor: 3800, perKmMinor: 100, hours: 'all', cars: rules.cars, updatedAt: new Date() });
  const both = await ask({});
  expect((await db.select().from(offer).where(eq(offer.requestId, both.id))).filter((o) => o.providerId === realId)).toHaveLength(1);
  await db.insert(setting).values({ key: 'transfer.auto_price', value: 'sample_only' }).onConflictDoUpdate({ target: setting.key, set: { value: 'sample_only' } }); // another test may have cleared settings
  const sampleOnly = await ask({});
  expect((await db.select().from(offer).where(eq(offer.requestId, sampleOnly.id))).filter((o) => o.providerId === realId)).toEqual([]);
  expect((await mine(sampleOnly.id)).length).toBe(1);
  await db.insert(setting).values({ key: 'transfer.auto_price', value: 'off' }).onConflictDoUpdate({ target: setting.key, set: { value: 'off' } });
  expect(await mine((await ask({})).id)).toEqual([]);
  await db.insert(setting).values({ key: 'transfer.auto_price', value: 'on' }).onConflictDoUpdate({ target: setting.key, set: { value: 'on' } }); // another test may have cleared settings
  await db.update(autoPrice).set({ on: false }).where(eq(autoPrice.providerId, realId));

  // Switched off by the company: nothing more goes out.
  await saveAutoRules(db, p, { ...rules, on: false });
  expect(await mine((await ask({})).id)).toEqual([]);
});
