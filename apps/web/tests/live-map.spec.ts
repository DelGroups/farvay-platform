import { expect, test, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { driverAtWork, partnerCar, partnerDriver, partnerMember, provider, ride, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { removeDriver } from '@/server/partner/fleet';
import { removeMember } from '@/server/partner/team';
import { companyPositions, shareAtWork, stopSharing, sweepPositions } from '@/server/partner/position';
import { sendOffer, type Partner } from '@/server/partner/service';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';
import { ownAddress, watch } from './helpers';

ownAddress(test, 9);
const view = (page: Page) => page.evaluate(() => document.body.dataset.v);

// The company's live map (ADR 0047), on an in-memory database of its own: a driver's own sign-in shares where it is
// while at work; only that company's owner and office see it, with what the driver does now and next; old or stopped
// places are gone.
test('drivers at work show on their own company map only, and stop showing when stale, stopped or removed', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const company = async (id: string) => {
    await db.insert(provider).values({ id, name: `Map ${id}`, service: 'transfer', sample: false });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const a = await company(`lm-a-${tag}`);
  const b = await company(`lm-b-${tag}`);
  const owner: Partner = { userId: `lo-${tag}`, email: `lo-${tag}@map.example`, role: 'owner', company: a };
  const office: Partner = { ...owner, userId: `ls-${tag}`, role: 'staff' };
  const otherOwner: Partner = { userId: `lb-${tag}`, email: `lb-${tag}@map.example`, role: 'owner', company: b };
  const driverOf = async (n: string) => {
    const memberId = `lmm-${n}-${tag}`;
    await db.insert(partnerMember).values({ id: memberId, providerId: a.id, email: `${n}-${tag}@map.example`, role: 'driver', addedBy: 'test' });
    const id = `lmd-${n}-${tag}`;
    await db.insert(partnerDriver).values({ id, providerId: a.id, name: `Driver ${n}`, addedBy: 'test', memberId });
    const p: Partner = { userId: `lu-${n}-${tag}`, email: `${n}-${tag}@map.example`, role: 'driver', company: a, memberId };
    return { id, p };
  };
  const elvin = await driverOf('elvin');
  const nigar = await driverOf('nigar');

  expect(await companyPositions(db, owner)).toEqual({ positions: [] });
  await expect(companyPositions(db, elvin.p)).rejects.toMatchObject({ status: 403 }); // drivers do not see each other
  await expect(shareAtWork(db, owner, { lat: 40.4, lng: 49.8, accuracy: 10 })).rejects.toMatchObject({ status: 403, code: 'drivers_only' });

  const t0 = new Date();
  await shareAtWork(db, elvin.p, { lat: 40.409264, lng: 49.867092, accuracy: 12 }, t0);
  await shareAtWork(db, nigar.p, { lat: 40.3777, lng: 49.892, accuracy: 30 }, t0);

  // Elvin has a ride on the way now and one later today; Nigar is free.
  await db.insert(partnerCar).values({ id: `lmc-${tag}`, providerId: a.id, model: 'Toyota Camry', plate: `LM-${Date.now() % 100000}`, year: 2022, car: 'sedan', level: 'comfort', seats: 3, addedBy: 'test' });
  const rider = `lr-${tag}`;
  await db.insert(user).values({ id: rider, name: rider, email: `${rider}@example.com`, emailVerified: true });
  const book = async (hours: number, step: string, k: string) => {
    const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + hours * 36e5).toISOString(), car: 'sedan', level: 'comfort', people: 1 }));
    const of = await sendOffer(db, owner, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
    const bk = await holdOffer(db, rider, of.id, { passengerName: 'Anna Weber', passengerPhone: '+994 50 123 45 67' });
    await settlePayment(db, (await startPayment(db, rider, bk.id, `lm-${k}-${tag}`)).id, 'succeeded');
    await db.insert(ride).values({ bookingId: bk.id, providerId: a.id, carId: `lmc-${tag}`, driverId: elvin.id, step, pin: '1234' });
  };
  await book(1, 'on_way', 'now');
  await book(5, 'assigned', 'next');

  const seen = (await companyPositions(db, office, new Date(t0.getTime() + 2 * 60_000))).positions;
  expect(seen).toHaveLength(2);
  const e = seen.find((x) => x.id === elvin.id)!;
  expect(e).toMatchObject({ lat: 40.4093, lng: 49.8671, state: 'go' }); // about 10 m, never the exact place
  expect(e.text).toMatch(/^On the way to .+, seen 2 min ago$/);
  expect(e.next).toMatch(/^Next: \d\d:\d\d, .+ → .+$/);
  expect(seen.find((x) => x.id === nigar.id)).toMatchObject({ state: 'free', text: 'Free, seen 2 min ago', next: 'No next ride' });

  // Another company sees none of them.
  expect(await companyPositions(db, otherOwner)).toEqual({ positions: [] });

  // After 10 minutes without news a driver is off the map; stopping or being removed deletes the place at once.
  expect((await companyPositions(db, owner, new Date(t0.getTime() + 11 * 60_000))).positions).toEqual([]);
  await stopSharing(db, nigar.p);
  expect(await db.select().from(driverAtWork).where(eq(driverAtWork.driverId, nigar.id))).toEqual([]);
  await removeDriver(db, owner, elvin.id);
  expect(await db.select().from(driverAtWork).where(eq(driverAtWork.driverId, elvin.id))).toEqual([]);

  // Places older than an hour go when the company's map is read, and by the sweep.
  const kamran = await driverOf('kamran');
  await shareAtWork(db, kamran.p, { lat: 40.4, lng: 49.85, accuracy: 20 }, new Date(Date.now() - 2 * 36e5));
  await companyPositions(db, owner);
  expect(await db.select().from(driverAtWork).where(eq(driverAtWork.driverId, kamran.id))).toEqual([]);
  await shareAtWork(db, kamran.p, { lat: 40.4, lng: 49.85, accuracy: 20 }, new Date(Date.now() - 2 * 36e5));
  await sweepPositions(db);
  expect(await db.select().from(driverAtWork).where(eq(driverAtWork.driverId, kamran.id))).toEqual([]);

  // Taken off the team: off the map at once.
  const rauf = await driverOf('rauf');
  await shareAtWork(db, rauf.p, { lat: 40.4, lng: 49.85, accuracy: 20 });
  await removeMember(db, owner, rauf.p.memberId!);
  expect(await db.select().from(driverAtWork).where(eq(driverAtWork.driverId, rauf.id))).toEqual([]);
});

test('the live map needs a company sign-in', async ({ request }) => {
  expect((await request.get('/api/v1/partner/positions')).status()).toBe(401);
  expect((await request.post('/api/v1/partner/driver/position', { data: { lat: 40.4, lng: 49.8, accuracy: 10 } })).status()).toBe(401);
  expect((await request.delete('/api/v1/partner/driver/position')).status()).toBe(401);
});

test('the panel map shows the company’s drivers at work from the server', async ({ page }, info) => {
  const w = watch(page);
  await page.goto('/partner#signin');
  await page.locator('#i-who').fill(`${info.project.name}@demo-partner.example`);
  await page.locator('#f-in button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('code');
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  const drivers = (await (await page.request.get('/api/v1/partner/cars')).json()).drivers as { id: string; name: string }[];
  expect(drivers.length).toBeGreaterThan(0);
  const d = drivers[0]!;
  // Nobody has shared yet on the test site, so the server's answer stands in for a driver's phone.
  await page.route('**/api/v1/partner/positions', (r) =>
    r.fulfill({ json: { positions: [{ id: d.id, lat: 40.3777, lng: 49.892, state: 'free', text: 'Free, seen now', next: 'No next ride', at: new Date().toISOString() }] } }),
  );
  await page.goto('/partner#drivers');
  await expect.poll(() => view(page)).toBe('drivers');
  await expect(page.locator('#main')).toContainText('Free, seen now');
  await expect(page.locator('#main')).toContainText(d.name);
  w.check();
});
