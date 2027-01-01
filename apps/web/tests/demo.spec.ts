import { expect, test } from '@playwright/test';
import { and, eq, lt } from 'drizzle-orm';
import { reports } from '@/server/admin/reports';
import { getDb } from '@/server/db';
import { booking, partnerCar, partnerDriver, provider, review, transferRequest, user } from '@/server/db/schema';
import { DEMO_COMPANY, ensureDemo, removeDemo } from '@/server/demo';
import { moneyOf } from '@/server/partner/money';
import { myBookings, openRequests, sendOffer, type Partner } from '@/server/partner/service';
import { publicReviews } from '@/server/reviews';

// Demo activity (ADR 0039): made-up rides for the sample car company, kept away from real companies and real reports,
// and gone when switched off. On an in-memory database of its own.
test.skip(({ isMobile }) => isMobile, 'runs once');

test('demo activity fills the sample company, stays out of real companies and reports, and goes when switched off', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const had = process.env.DEMO_ACTIVITY;
  process.env.DEMO_ACTIVITY = '1';
  try {
    await db.insert(provider).values({ id: DEMO_COMPANY, name: 'Demo Transfers (sample)', service: 'transfer', sample: true }).onConflictDoNothing();
    for (const [id, model, plate, year, car, level] of [
      ['corolla', 'Toyota Corolla, black', '10-AB-204', 2020, 'sedan', 'economy'],
      ['camry', 'Toyota Camry, white', '99-CD-518', 2022, 'sedan', 'comfort'],
      ['vito', 'Mercedes-Benz Vito, black', '77-EF-090', 2021, 'van', 'comfort'],
    ] as const)
      await db
        .insert(partnerCar)
        .values({ id: `demo-car-${id}`, providerId: DEMO_COMPANY, model, plate, year, car, level, seats: car === 'van' ? 7 : 4, status: 'ready', addedBy: 'system' })
        .onConflictDoNothing();
    for (const id of ['elvin', 'nigar', 'rauf'])
      await db.insert(partnerDriver).values({ id: `demo-driver-${id}`, providerId: DEMO_COMPANY, name: id, about: '', addedBy: 'system' }).onConflictDoNothing();
    const [co] = await db.select().from(provider).where(eq(provider.id, DEMO_COMPANY));
    const p: Partner = { userId: 'demo-owner', email: 'owner@demo-partner.example', role: 'owner', company: co! };
    const tag = `real-${Date.now()}`;
    const [realCo] = await db.insert(provider).values({ id: tag, name: 'Real Cars', service: 'transfer', sample: false }).returning();
    const real: Partner = { userId: `u-${tag}`, email: `${tag}@co.example`, role: 'owner', company: realCo! };

    const before = await reports(db);
    const now = new Date();
    expect(await ensureDemo(db, now, true)).toBe(true);

    // The panel has finished rides, rides coming, one to give to a driver, money and reviews.
    const mine = await myBookings(db, p);
    const demo = mine.filter((b) => b.ref.startsWith('RB-D'));
    expect(demo.filter((b) => b.status === 'completed').length).toBeGreaterThan(15);
    expect(demo.filter((b) => b.status === 'paid').length).toBeGreaterThanOrEqual(4);
    expect(demo.some((b) => b.status === 'paid' && !b.driveBy.driverId)).toBe(true);
    expect(demo.find((b) => b.status === 'completed')!.history.map((h) => h.text)).toContain('Ride done');
    const money = await moneyOf(db, p);
    expect(money.waiting.total).toBeGreaterThan(0);
    expect((await db.select().from(review).where(eq(review.providerId, DEMO_COMPANY))).length).toBeGreaterThan(5);

    // Open demo requests reach the sample company only.
    const openDemo = (list: { ref: string }[]) => list.filter((r) => r.ref.startsWith('RQ-D'));
    expect(openDemo(await openRequests(db, p)).length).toBe(3);
    expect(openDemo(await openRequests(db, real))).toEqual([]);
    // Nor by id: a real company offering on a demo request gets 404.
    const demoOpen = openDemo(await openRequests(db, p))[0] as unknown as { id: string };
    await expect(sendOffer(db, real, demoOpen.id, { total: 40, carModel: 'Toyota Camry', carYear: 2023, payOnSite: false, luggageChecked: true })).rejects.toMatchObject({ status: 404 });
    // Made-up reviews never show on the public reviews page.
    expect((await publicReviews(db, DEMO_COMPANY)).list.length).toBe(0);

    // Real reports leave the demo out.
    const after = await reports(db);
    expect(after.way).toEqual(before.way);
    expect(after.total.bookings).toBe(before.total.bookings);

    // Running again adds nothing; days later the passed rides are finished.
    const count = async () => (await db.select().from(booking).innerJoin(user, eq(user.id, booking.customerId)).where(eq(user.demo, true))).length;
    const n = await count();
    await ensureDemo(db, now, true);
    expect(await count()).toBe(n);
    await ensureDemo(db, new Date(now.getTime() + 4 * 864e5), true);
    const later = (await myBookings(db, p)).filter((b) => b.ref.startsWith('RB-D'));
    expect(later.filter((b) => b.status === 'paid' && Date.parse(b.ride.pickupAt) < now.getTime() + 3 * 864e5).length).toBe(0);

    // The window moves on: nothing older than 21 days stays.
    await ensureDemo(db, new Date(now.getTime() + 30 * 864e5), true);
    const old = await db
      .select()
      .from(transferRequest)
      .innerJoin(user, eq(user.id, transferRequest.customerId))
      .where(and(eq(user.demo, true), lt(transferRequest.pickupAt, new Date(now.getTime() + 9 * 864e5 - 3600e3))));
    expect(old.length).toBe(0);

    // Switched off: every demo row goes.
    expect(await removeDemo(db)).toBeGreaterThan(0);
    expect(await count()).toBe(0);
    expect((await db.select().from(transferRequest).where(eq(transferRequest.customerId, 'demo-traveller-0'))).length).toBe(0);
    expect((await db.select().from(user).where(eq(user.demo, true))).length).toBe(0);
  } finally {
    if (had === undefined) delete process.env.DEMO_ACTIVITY;
    else process.env.DEMO_ACTIVITY = had;
  }
});
