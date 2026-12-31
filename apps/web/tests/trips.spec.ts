import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { offer, priceRequest, transferRequest, trip, user } from '@/server/db/schema';
import { createTrip, getTrip, myTrips, TripInput } from '@/server/trips';

// "Get offers for all" from the trip planner (ADR 0026), on an in-memory database of its own.
test('a planned trip asks drivers for every ride and Baku hotels for its nights, all or nothing', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `trip-${Date.now()}`;
  const me = `me-${tag}`;
  const other = `other-${tag}`;
  for (const id of [me, other]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const day = (d: number) => new Date(Date.now() + 4 * 36e5 + d * 864e5).toISOString().slice(0, 10);
  const plan = {
    adults: 2,
    children: 1,
    car: 'sedan',
    level: 'comfort',
    luggage: { cabin: 1, medium: 2, large: 0, xl: 0, special: [] },
    rides: [
      { from: 'gyd', to: 'baku', day: day(5), at: '14:30' },
      { from: 'baku', to: 'gabala', day: day(7) },
      { from: 'gabala', to: 'sheki', day: day(8) },
      { from: 'sheki', to: 'gyd', day: day(9) },
    ],
    dayTrips: [{ town: 'gabala', day: day(8), what: 'Tufandag cable cars', at: '09:00' }],
    stays: [
      { town: 'baku', checkIn: day(5), checkOut: day(7), level: 'mid' },
      { town: 'gabala', checkIn: day(7), checkOut: day(9), level: 'top' },
    ],
  };
  const why = (x: Record<string, unknown>) => {
    const r = TripInput.safeParse({ ...plan, ...x });
    return r.success ? null : r.error.issues[0]!.path.join('.');
  };
  expect(why({ luggage: undefined })).toBe('luggage'); // bags by number and size first
  expect(why({ rides: [{ from: 'baku', to: 'baku', day: day(5) }] })).toBe('rides.0.to');
  expect(why({ rides: [{ from: 'baku', to: 'tbilisi', day: day(5) }] })).toBe('rides.0.to');
  expect(why({ adults: 5, children: 3 })).toBe('children');
  expect(why({ rides: [], dayTrips: [], stays: [] })).toBe('rides');

  // Too many people for a sedan: refused, and nothing at all is sent.
  await expect(createTrip(db, me, TripInput.parse({ ...plan, adults: 5, children: 2 }))).rejects.toMatchObject({ status: 422, code: 'over_capacity' });
  expect(await db.select().from(trip).where(eq(trip.customerId, me))).toHaveLength(0);
  expect(await db.select().from(transferRequest).where(eq(transferRequest.customerId, me))).toHaveLength(0);

  const t = await createTrip(db, me, TripInput.parse(plan));
  expect(t.ref).toMatch(/^TR/);
  expect(t.rides).toHaveLength(5);
  expect(t.rides[0]).toMatchObject({ from: 'Baku airport', to: 'Baku', kind: 'transfer', status: 'open' });
  expect(t.rides[0]!.pickupAt).toBe(new Date(`${day(5)}T14:30:00+04:00`).toISOString());
  expect(t.rides.find((r) => r.kind === 'hourly')).toMatchObject({ from: 'Gabala', to: '' });
  const reqs = await db.select().from(transferRequest).where(eq(transferRequest.tripId, t.id));
  expect(reqs).toHaveLength(5);
  expect(reqs.every((r) => r.people === 3 && r.luggage && r.car === 'sedan' && r.level === 'comfort')).toBe(true);
  // A long road gets a fair sample price from the planner's own formula (211 km Baku to Gabala), not the city estimate.
  const gab = reqs.find((r) => r.toPlace === 'Gabala')!;
  const prices = (await db.select().from(offer).where(eq(offer.requestId, gab.id))).map((o) => o.totalMinor / 100);
  expect(Math.min(...prices)).toBeGreaterThan(150);
  // Nights: Baku's hotels are asked; Gabala has no hotels on Ride2Room yet and says so.
  expect(t.stays[0]).toMatchObject({ town: 'Baku', status: 'asked' });
  expect(t.stays[1]).toMatchObject({ town: 'Gabala', status: 'no_hotels_yet' });
  expect(t.stays[1]!.note).toContain('No hotels in Gabala');
  expect(await db.select().from(priceRequest).where(eq(priceRequest.tripId, t.id))).toHaveLength(1);

  // Only the traveller sees it.
  expect((await getTrip(db, me, t.id)).id).toBe(t.id);
  await expect(getTrip(db, other, t.id)).rejects.toMatchObject({ status: 404 });
  expect(await myTrips(db, other)).toHaveLength(0);
  expect((await myTrips(db, me)).map((x) => x.id)).toEqual([t.id]);

  // Five trips a day at most.
  const small = TripInput.parse({ ...plan, rides: [], dayTrips: [], stays: [{ town: 'baku', checkIn: day(5), checkOut: day(6) }] });
  for (let i = 0; i < 4; i++) await createTrip(db, me, small);
  await expect(createTrip(db, me, small)).rejects.toMatchObject({ status: 429, code: 'too_many_trips' });
});
