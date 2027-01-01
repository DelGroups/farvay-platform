import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { offer, priceRequest, transferRequest, trip, user } from '@/server/db/schema';
import { purgeDeleted } from '@/server/me';
import { createRequest, RequestInput } from '@/server/transfers/service';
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
    dayTrips: [{ town: 'gabala', day: day(8), what: 'Tufandag cable cars', at: '09:00', hours: 4 }],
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
  expect(why({ dayTrips: [{ town: 'gabala', day: day(8), hours: 3 }] })).toBe('dayTrips.0.hours'); // 2, 4, 8 or 10 hours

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
  expect(reqs.find((r) => r.kind === 'hourly')!.hours).toBe(4); // the hours the planned day takes
  expect(reqs.find((r) => r.kind === 'hourly')!.outsideCity).toBe(true); // a day out leaves the town unless it says not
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

test('one cap on open requests covers the transfer page and the planner; a purge takes the planner words', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `cap-${Date.now()}`;
  const me = `cap-${tag}`;
  await db.insert(user).values({ id: me, name: me, email: `${me}@example.com`, emailVerified: true });
  const day = (d: number) => new Date(Date.now() + 4 * 36e5 + d * 864e5).toISOString().slice(0, 10);
  const lug = { cabin: 1, medium: 0, large: 0, xl: 0, special: [] };
  // A day out: contact details in its words are taken out before companies see them.
  const t = await createTrip(
    db,
    me,
    TripInput.parse({ adults: 2, luggage: lug, dayTrips: [{ town: 'sheki', day: day(4), what: 'Palace, call +994 50 111 22 33', outsideCity: false, hours: 2 }] }),
  );
  const [r] = await db.select().from(transferRequest).where(eq(transferRequest.tripId, t.id));
  expect(r).toMatchObject({ outsideCity: false, hours: 2 }); // a driver for a day inside the town stays in it
  expect(r!.note).toContain('[removed]');
  expect(r!.note).not.toContain('111 22 33');

  // 29 more from the transfer page: 30 open, the most at once.
  for (let i = 0; i < 29; i++)
    await createRequest(db, me, RequestInput.parse({ from: 'Baku airport', to: 'Old City', pickupAt: `${day(3)}T10:00:00+04:00`, people: 1 }));
  await expect(createRequest(db, me, RequestInput.parse({ from: 'Baku airport', to: 'Old City', pickupAt: `${day(3)}T10:00:00+04:00`, people: 1 }))).rejects.toMatchObject({ status: 429, code: 'too_many_requests' });
  // A trip with a ride is refused whole, with a message that says how many it asks for: no trip is written.
  await expect(createTrip(db, me, TripInput.parse({ adults: 1, luggage: lug, rides: [{ from: 'gyd', to: 'baku', day: day(3) }] }))).rejects.toThrow(/asks drivers for 1 rides and days.*30 now/);
  const before = (await db.select().from(trip).where(eq(trip.customerId, me))).length;
  await expect(createTrip(db, me, TripInput.parse({ adults: 1, luggage: lug, rides: [{ from: 'gyd', to: 'baku', day: day(3) }] }))).rejects.toMatchObject({ status: 429 });
  expect(await db.select().from(trip).where(eq(trip.customerId, me))).toHaveLength(before);

  // Deleted and purged after 30 days: the planner's words and request notes go, the trip's shape stays.
  await db.update(user).set({ deletedAt: new Date(Date.now() - 31 * 864e5) }).where(eq(user.id, me));
  await purgeDeleted(db);
  const [kept] = await db.select().from(trip).where(eq(trip.id, t.id));
  expect((kept!.plan as { dayTrips: { what: string; town: string }[] }).dayTrips[0]).toMatchObject({ town: 'sheki', what: '' });
  expect((await db.select().from(transferRequest).where(eq(transferRequest.id, r!.id)))[0]!.note).toBeNull();
});

test('the planner places, roads and hotel kinds are public, with the ids a trip takes', async ({ request }) => {
  const res = await request.get('/api/v1/trips/places');
  expect(res.status()).toBe(200);
  const { places, roads, hotelLevels } = await res.json();
  expect(places).toContainEqual({ id: 'gyd', name: 'Baku airport', kind: 'airport' });
  expect(places).toContainEqual({ id: 'sheki', name: 'Sheki', kind: 'town' });
  expect(roads).toContainEqual({ from: 'baku', to: 'sheki', km: 291, minutes: 250 });
  // Every town is reachable from Baku and from the airport.
  for (const p of places.filter((x: { id: string }) => x.id !== 'baku' && x.id !== 'gyd'))
    for (const a of ['baku', 'gyd']) expect(roads.some((r: { from: string; to: string }) => (r.from === a && r.to === p.id) || (r.to === a && r.from === p.id)), `${a}-${p.id}`).toBe(true);
  expect(hotelLevels.map((l: { id: string }) => l.id)).toEqual(['low', 'mid', 'top']);
  // The served ids are the ones a trip takes, so the two cannot drift apart.
  for (const p of places) expect(TripInput.shape.rides.unwrap().element.shape.from.safeParse(p.id).success, p.id).toBe(true);
  for (const l of hotelLevels) expect(TripInput.shape.stays.unwrap().element.shape.level.safeParse(l.id).success, l.id).toBe(true);
  expect(hotelLevels[1]).toMatchObject({ name: 'Comfortable', stars: [3, 4] });
});
