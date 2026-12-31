import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { booking, provider, setting, user } from '@/server/db/schema';
import { record } from '@/server/events';
import { settlePayment, startPayment } from '@/server/payments';
import { moneyOf } from '@/server/partner/money';
import { sendOffer, type Partner } from '@/server/partner/service';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// The company's money page, on an in-memory database of its own: only an owner sees it; it counts the company's own rides
// only; the company's part follows Ride2Room's share from the database (a test value here, never the real one).
test('an owner sees where each AZN of the company is, and nobody else does', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const p: Partner = { userId: `ma-${tag}`, email: `ma-${tag}@money.example`, role: 'owner', company: await mk(`money-a-${tag}`) };
  const other: Partner = { userId: `mb-${tag}`, email: `mb-${tag}@money.example`, role: 'owner', company: await mk(`money-b-${tag}`) };
  const rider = `mr-${tag}`;
  await db.insert(user).values({ id: rider, name: rider, email: `${rider}@example.com`, emailVerified: true });

  const ride = async (total: number) => {
    const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 2 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
    const of = await sendOffer(db, p, req.id, { total, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
    const b = await holdOffer(db, rider, of.id, { passengerName: 'Anna Weber', passengerPhone: '+994 50 123 45 67' });
    await settlePayment(db, (await startPayment(db, rider, b.id, `k-${b.id}`)).id, 'succeeded');
    return b;
  };
  await ride(40); // paid, not driven yet
  const done = await ride(60);
  await db.update(booking).set({ status: 'completed' }).where(eq(booking.id, done.id));
  await record(db, 'booking', done.id, 'booking.ride_done', `user:${p.userId}`, {});
  await ride(10).then((b) => db.update(booking).set({ status: 'cancelled' }).where(eq(booking.id, b.id))); // not counted

  await expect(moneyOf(db, { ...p, role: 'staff' })).rejects.toMatchObject({ status: 403 });
  await expect(moneyOf(db, { ...p, role: 'driver' })).rejects.toMatchObject({ status: 403 });

  // Without the share rule: full prices only.
  await db.delete(setting).where(eq(setting.key, 'rules.share.car'));
  const full = await moneyOf(db, p);
  expect(full.sharePercent).toBeNull();
  expect(full.booked).toEqual({ rides: 1, total: 40, yours: null });
  expect(full.waiting).toEqual({ rides: 1, total: 60, yours: null });
  expect(full.weeks).toHaveLength(8);
  expect(full.weeks[7]).toMatchObject({ rides: 1, total: 60 });
  expect(full.payouts).toEqual([]);

  // With a test share of 10%: the company's part.
  await db.insert(setting).values({ key: 'rules.share.car', value: 10 }).onConflictDoUpdate({ target: setting.key, set: { value: 10 } });
  const part = await moneyOf(db, p);
  expect(part.booked.yours).toBe(36);
  expect(part.waiting.yours).toBe(54);

  // Another company sees none of it.
  const theirs = await moneyOf(db, other);
  expect(theirs.booked.rides + theirs.waiting.rides).toBe(0);
  await db.delete(setting).where(eq(setting.key, 'rules.share.car'));
});
