import { expect, test, type APIRequestContext } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { offer, provider, user } from '@/server/db/schema';
import { saveAutoRules } from '@/server/partner/auto';
import { getArea, getNotify, NOTIFY_DEFAULT, saveArea, saveNotify, wantRequestMail } from '@/server/partner/prefs';
import { openRequests, type Partner } from '@/server/partner/service';
import { createRequest, RequestInput } from '@/server/transfers/service';

// Notification choices and the work area (ADR 0038).
test.skip(({ isMobile }) => isMobile, 'API tests run once');

// On an in-memory database of its own, so no other test's company changes its area.
test('the work area decides which requests a company sees and prices automatically; each person keeps their own notifications', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const coId = `area-co-${tag}`;
  await db.insert(provider).values({ id: coId, name: 'Area Cars (sample)', service: 'transfer', sample: true });
  const [company] = await db.select().from(provider).where(eq(provider.id, coId));
  const p: Partner = { userId: `owner-${tag}`, email: `owner-${tag}@area.example`, role: 'owner', company: company! };
  const staff: Partner = { ...p, userId: `staff-${tag}`, email: `staff-${tag}@area.example`, role: 'staff' };
  const rider = `rider-${tag}`;
  for (const [id, email] of [[p.userId, p.email], [staff.userId, staff.email], [rider, `${rider}@example.com`]] as const)
    await db.insert(user).values({ id, name: 'X', email, emailVerified: true });

  // Notifications: defaults, then each person's own.
  expect(await getNotify(db, p)).toMatchObject(NOTIFY_DEFAULT);
  await saveNotify(db, p, { ...NOTIFY_DEFAULT, mail: 0, min: 3 });
  expect(await getNotify(db, p)).toMatchObject({ mail: 0, min: 3 });
  expect(await getNotify(db, staff)).toMatchObject({ mail: 1, min: 1 });
  // "By email" off: no new-request emails to that person; others still get them.
  expect(await wantRequestMail(db, [p.email, staff.email, 'nobody@area.example'])).toEqual([staff.email, 'nobody@area.example']);

  // Work area: only owner and office staff; a driver is refused.
  await expect(getArea(db, { ...p, role: 'driver' })).rejects.toMatchObject({ status: 403 });
  expect(await getArea(db, p)).toMatchObject({ air: 1, far: 1, km: 60 });

  const pickupAt = new Date(Date.now() + 3 * 864e5).toISOString();
  const ask = (from: string, to: string) => createRequest(db, rider, RequestInput.parse({ from, to, pickupAt, car: 'sedan', level: 'economy', people: 2 }));
  const airport = await ask('Baku airport', 'City centre');
  const city = await ask('City centre', 'Sea Breeze');
  const far = await ask('City centre', 'Gabala');
  const seen = async () => new Set((await openRequests(db, p)).map((r) => r.id));
  let s = await seen();
  expect([s.has(airport.id), s.has(city.id), s.has(far.id)]).toEqual([true, true, true]);

  await saveArea(db, staff, { base: 'Baku, Narimanov', km: 40, air: 0, far: 0 });
  s = await seen();
  expect([s.has(airport.id), s.has(city.id), s.has(far.id)]).toEqual([false, true, false]);

  // No automatic price goes out outside the area.
  await saveAutoRules(db, p, { on: true, low: { sedan: 20, suv: 30, van: 38 }, perKm: 1.2, hours: 'all', cars: [{ car: 'sedan', level: 'economy', model: 'Toyota Corolla', year: 2020 }] });
  const mine = async (id: string) => (await db.select().from(offer).where(eq(offer.requestId, id))).filter((o) => o.providerId === coId);
  expect(await mine((await ask('Baku airport', 'City centre')).id)).toEqual([]);
  await saveArea(db, p, { base: 'Baku, Narimanov', km: 40, air: 1, far: 0 });
  expect(await mine((await ask('Baku airport', 'City centre')).id)).toHaveLength(1);
});

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  expect((await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
}

test('through the API: a person sees only their own notifications; strangers and hotels are refused the work area', async ({ playwright, baseURL }) => {
  const ctx = (ip: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  const stranger = await ctx('198.51.100.61');
  const tours = await ctx('198.51.100.62');
  const hotel = await ctx('198.51.100.63');
  expect((await stranger.get('/api/v1/partner/notify-settings')).status()).toBe(401);
  await signIn(stranger, `stranger-prefs-${Date.now()}@example.com`);
  expect((await stranger.get('/api/v1/partner/notify-settings')).status()).toBe(403);
  expect((await stranger.put('/api/v1/partner/work-area', { data: { base: 'x', km: 10, air: 1, far: 1 } })).status()).toBe(403);

  // A tour company keeps its area; a bad value is refused.
  await signIn(tours, 'owner@demo-tours.example');
  expect((await tours.put('/api/v1/partner/work-area', { data: { base: 'Baku', km: 100, air: 0, far: 1 } })).status()).toBe(200);
  expect((await (await tours.get('/api/v1/partner/work-area')).json()).area).toMatchObject({ base: 'Baku', km: 100, air: 0 });
  expect((await tours.put('/api/v1/partner/work-area', { data: { base: 'Baku', km: 1, air: 0, far: 1 } })).status()).toBe(422);
  expect((await tours.put('/api/v1/partner/notify-settings', { data: { ...NOTIFY_DEFAULT, chat: 0, extra: 1 } })).status()).toBe(422);

  // A hotel has no work area; its notifications are its own.
  await signIn(hotel, 'owner@demo-hotel.example');
  expect((await hotel.get('/api/v1/partner/work-area')).status()).toBe(422);
  expect((await hotel.put('/api/v1/partner/notify-settings', { data: { ...NOTIFY_DEFAULT, paid: 0 } })).status()).toBe(200);
  expect((await (await tours.get('/api/v1/partner/notify-settings')).json()).notify.paid).toBe(1);
});
