import { expect, test } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { findRoad, price } from '@/lib/transfers';
import { NOW_ASK_MS, NOW_ETA_MINUTES, NOW_FREE_CANCEL_MS } from '@/lib/ride-now';
import { getDb } from '@/server/db';
import { event, offer, provider, transferRequest, user } from '@/server/db/schema';
import { sendOffer, type Partner } from '@/server/partner/service';
import { cancelRequest, createRequest, holdOffer, listOffers, RequestInput } from '@/server/transfers/service';

// Ride now (ADR 0032), on an in-memory database of its own: the nearest company takes the ride at the fixed price,
// only one company gets it, and the traveller may stop it while it waits.
test('ride now goes at the fixed price to the first company that takes it', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const rider = `now-rider-${tag}`;
  await db.insert(user).values({ id: rider, name: 'Rider', email: `${rider}@example.com`, emailVerified: true });
  const company = async (id: string): Promise<Partner> => {
    await db.insert(provider).values({ id, name: `Now Cars ${id}`, service: 'transfer' });
    const [c] = await db.select().from(provider).where(eq(provider.id, id));
    const p: Partner = { userId: `owner-${id}`, email: `owner-${id}@now.example`, role: 'owner', company: c! };
    await db.insert(user).values({ id: p.userId, name: 'Owner', email: p.email, emailVerified: true });
    return p;
  };
  const one = await company(`now-a-${tag}`);
  const two = await company(`now-b-${tag}`);
  const ask = (x: Record<string, unknown> = {}) =>
    RequestInput.parse({ from: 'Heydar Aliyev Airport', to: 'Fairmont Baku', car: 'sedan', level: 'comfort', people: 2, luggage: { cabin: 1, medium: 0, large: 1, xl: 0, special: [] }, mode: 'now', ...x });

  // A ride now needs no pickup time, but it is one way, with no stops, on a road with a fixed price.
  expect(RequestInput.safeParse({ from: 'Heydar Aliyev Airport', to: 'Fairmont Baku', mode: 'offers' }).success).toBe(false);
  expect(RequestInput.safeParse({ from: 'Heydar Aliyev Airport', to: 'Fairmont Baku', mode: 'now', stops: [{ at: 'Old City', minutes: 15 }] }).success).toBe(false);
  await expect(createRequest(db, rider, ask({ to: 'A farm far away' }))).rejects.toMatchObject({ status: 422, code: 'no_ride_now' });

  const now = new Date();
  const r = await createRequest(db, rider, ask(), now);
  expect(r.mode).toBe('now');
  expect(r.pickupAt.getTime()).toBe(now.getTime() + NOW_ETA_MINUTES.sedan!.comfort! * 60_000);
  expect(r.offersCloseAt.getTime()).toBe(now.getTime() + NOW_ASK_MS);
  const fixed = price(findRoad('Heydar Aliyev Airport', 'Fairmont Baku')!, 'sedan', 'comfort');
  // The nearest sample company says yes a few seconds later, at the fixed price; no automatic prices.
  expect((await listOffers(db, rider, r.id, now)).offers).toHaveLength(0);
  const later = new Date(now.getTime() + 5000);
  const sample = (await listOffers(db, rider, r.id, later)).offers;
  expect(sample).toHaveLength(1);
  expect(sample[0]!.total).toBe(fixed);
  expect(Date.parse(sample[0]!.freeCancelUntil)).toBe(now.getTime() + NOW_FREE_CANCEL_MS);

  // A real company takes it only at the fixed price, after seeing the bags; the sample's yes gives way to it.
  const car = { carModel: 'Toyota Camry', carYear: 2023, payOnSite: false, luggageChecked: true };
  await expect(sendOffer(db, one, r.id, { ...car, total: fixed! + 5 }, later)).rejects.toMatchObject({ status: 422, code: 'ride_now_fixed_price' });
  await expect(sendOffer(db, one, r.id, { ...car, total: fixed!, luggageChecked: false }, later)).rejects.toMatchObject({ code: 'luggage_not_checked' });
  const took = await sendOffer(db, one, r.id, { ...car, total: fixed! }, later);
  expect(took.total).toBe(fixed);
  const offers = (await listOffers(db, rider, r.id, later)).offers;
  expect(offers.filter((o) => o.status === 'active').map((o) => o.company.id)).toEqual([one.company.id]);
  expect(await db.select().from(event).where(and(eq(event.entityId, sample[0]!.id), eq(event.type, 'offer.withdrawn')))).toHaveLength(1);
  // Only one company gets the ride.
  await expect(sendOffer(db, two, r.id, { ...car, total: fixed! }, later)).rejects.toMatchObject({ status: 409, code: 'ride_now_taken' });
  // The page may still show the sample's withdrawn yes: holding it is refused.
  await expect(holdOffer(db, rider, sample[0]!.id, {}, later)).rejects.toMatchObject({ status: 409, code: 'offer_taken' });

  // The traveller held the sample's yes first: a real company can no longer take the ride.
  const r3 = await createRequest(db, rider, ask(), now);
  const [s3] = await db.select().from(offer).where(eq(offer.requestId, r3.id));
  await holdOffer(db, rider, s3!.id, {}, later);
  await expect(sendOffer(db, two, r3.id, { ...car, total: fixed! }, later)).rejects.toMatchObject({ status: 409, code: 'ride_now_taken' });
  // A stop and a hold at the same moment: only one of them wins.
  const r4 = await createRequest(db, rider, ask(), now);
  const [s4] = await db.select().from(offer).where(eq(offer.requestId, r4.id));
  const both = await Promise.allSettled([cancelRequest(db, rider, r4.id), holdOffer(db, rider, s4!.id, {}, later)]);
  expect(both.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  // After the 2 minutes of asking nobody can take it.
  const r2 = await createRequest(db, rider, ask(), now);
  await expect(sendOffer(db, two, r2.id, { ...car, total: fixed! }, new Date(now.getTime() + NOW_ASK_MS + 1))).rejects.toMatchObject({ code: 'request_closed' });

  // "Cancel, free": the traveller stops a waiting request; nobody else can; its offers cannot be held any more.
  await db.insert(user).values({ id: `${rider}-x`, name: 'Other', email: `${rider}-x@example.com`, emailVerified: true });
  await expect(cancelRequest(db, `${rider}-x`, r2.id)).rejects.toMatchObject({ status: 404 });
  expect((await cancelRequest(db, rider, r2.id)).status).toBe('cancelled');
  expect((await cancelRequest(db, rider, r2.id)).status).toBe('cancelled'); // again: the same answer
  const [o2] = await db.select().from(offer).where(eq(offer.requestId, r2.id));
  expect(o2!.status).toBe('withdrawn'); // its offers close with it
  await expect(holdOffer(db, rider, o2!.id, {}, later)).rejects.toMatchObject({ status: 409, code: 'request_not_open' });
  // A request with a booking is cancelled through the booking.
  await holdOffer(db, rider, took.id, {}, later);
  await expect(cancelRequest(db, rider, r.id)).rejects.toMatchObject({ status: 409 });
  const [row] = await db.select().from(transferRequest).where(eq(transferRequest.id, r.id));
  expect(row!.status).toBe('open');
});

test('only the traveller who sent a request can stop it, through the API', async ({ playwright, baseURL }, info) => {
  const phone = info.project.name === 'phone' ? 1 : 0;
  const ctx = async (ip: string, email: string) => {
    const c = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
    await c.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
    expect((await c.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
    return c;
  };
  const ip = (n: number) => `198.18.8.${n * 2 + phone + info.retry * 10}`;
  const me = await ctx(ip(1), `now-api-${info.project.name}-${Date.now()}@example.com`);
  const other = await ctx(ip(2), `now-api-x-${info.project.name}-${Date.now()}@example.com`);
  const anon = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL! } });
  const res = await me.post('/api/v1/transfers/requests', {
    headers: { 'Idempotency-Key': `now-${Date.now()}-${phone}` },
    data: { from: 'Heydar Aliyev Airport', to: 'Fairmont Baku', car: 'sedan', level: 'economy', people: 1, luggage: { cabin: 1, medium: 0, large: 0, xl: 0, special: [] }, mode: 'now' },
  });
  expect(res.status(), await res.text()).toBe(201);
  const id = ((await res.json()).request ?? (await res.json())).id as string;
  expect((await anon.post(`/api/v1/transfers/requests/${id}/cancel`)).status()).toBe(401);
  expect((await other.post(`/api/v1/transfers/requests/${id}/cancel`)).status()).toBe(404);
  const mine = await me.post(`/api/v1/transfers/requests/${id}/cancel`);
  expect(mine.status()).toBe(200);
  expect((await mine.json()).request).toMatchObject({ status: 'cancelled', mode: 'now' });
});
