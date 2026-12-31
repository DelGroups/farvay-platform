import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { offer, user } from '@/server/db/schema';
import { requestForPartner } from '@/server/partner/service';
import { createRequest, requestView, RequestInput } from '@/server/transfers/service';

// Stops, a return trip and a car by the hour (ADR 0024), on an in-memory database of its own.
test('a request can have stops, a way back, or be a car by the hour, and companies see the whole trip', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const rider = `shape-${Date.now()}`;
  await db.insert(user).values({ id: rider, name: 'Rider', email: `${rider}@example.com`, emailVerified: true });
  const day = (d: number, h = 0) => new Date(Date.now() + d * 864e5 + h * 3600e3).toISOString();
  const base = { from: 'Baku airport', to: 'City centre', pickupAt: day(3), car: 'sedan', level: 'economy', people: 2 };
  const parse = (x: Record<string, unknown>) => RequestInput.safeParse({ ...base, ...x });
  const why = (x: Record<string, unknown>) => {
    const r = parse(x);
    return r.success ? null : r.error.issues[0]!.path.join('.');
  };

  // What the input refuses, and says where.
  expect(why({ stops: [{ at: 'A1', minutes: 15 }, { at: 'B2', minutes: 30 }, { at: 'C3', minutes: 60 }] })).toBe('stops');
  expect(why({ stops: [{ at: 'Old City', minutes: 20 }] })).toBe('stops.0.minutes');
  expect(why({ returnAt: day(3, 0.5) })).toBe('returnAt'); // less than an hour after
  expect(why({ returnAt: day(40) })).toBe('returnAt'); // more than 30 days after
  expect(why({ sameDriverBack: true })).toBe('sameDriverBack'); // no way back
  expect(why({ kind: 'hourly', to: undefined })).toBe('hours');
  expect(why({ kind: 'hourly', to: undefined, hours: 3 })).toBe('hours');
  expect(why({ kind: 'hourly', to: undefined, hours: 4, stops: [{ at: 'Old City', minutes: 15 }] })).toBe('stops');
  expect(why({ hours: 4 })).toBe('hours');
  expect(why({ to: undefined })).toBe('to');
  // The fixed price is only for a plain one-way ride.
  await expect(
    createRequest(db, rider, RequestInput.parse({ ...base, mode: 'fixed', stops: [{ at: 'Old City', minutes: 15 }] })),
  ).rejects.toMatchObject({ status: 422, code: 'no_fixed_price' });

  // Both ways with a stop: the sample companies price the whole trip; the company sees all of it.
  const both = await createRequest(
    db,
    rider,
    RequestInput.parse({ ...base, returnAt: day(5), sameDriverBack: true, stops: [{ at: 'Old City', minutes: 60 }] }),
  );
  const view = requestView(both);
  expect(view).toMatchObject({ kind: 'transfer', sameDriverBack: true, stops: [{ at: 'Old City', minutes: 60 }], trip: 'Baku airport to City centre via Old City, and back' });
  expect(view.returnAt).not.toBeNull();
  const partner = requestForPartner(both);
  expect(partner).toMatchObject({ trip: view.trip, fixedPrice: null, stops: view.stops, sameDriverBack: true });
  const plain = await createRequest(db, rider, RequestInput.parse(base));
  const cheapest = async (id: string) => Math.min(...(await db.select().from(offer).where(eq(offer.requestId, id))).map((o) => o.totalMinor));
  // About 1.9 times one way, plus a stop (the sample companies' numbers; each company has its own factor on top).
  expect(await cheapest(both.id)).toBeGreaterThan((await cheapest(plain.id)) * 1.9);

  // By the hour: no "to", the hours, and whether the driver may leave the city.
  const hourly = await createRequest(db, rider, RequestInput.parse({ ...base, kind: 'hourly', to: undefined, hours: 4, outsideCity: true }));
  expect(requestView(hourly)).toMatchObject({ kind: 'hourly', hours: 4, outsideCity: true, to: '', trip: '4 hours from Baku airport' });
  expect(requestForPartner(hourly)).toMatchObject({ km: null, fixedPrice: null, hours: 4 });
  expect(await cheapest(hourly.id)).toBeGreaterThan(0);
});
