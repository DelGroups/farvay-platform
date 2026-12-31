import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { booking, event, payment, provider, user } from '@/server/db/schema';
import { startPayment } from '@/server/payments';
import { sandboxNotices, takeNotice } from '@/server/payments/notice';
import { sendOffer, type Partner } from '@/server/partner/service';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// Gateway notices (ADR 0023): only a signed, fresh notice with the right amount settles a payment, and only once.
test.skip(({ isMobile }) => isMobile, 'server rules: one size is enough');

const signed = (body: object, now = new Date()) => {
  const text = JSON.stringify(body);
  return { text, headers: new Headers({ 'r2r-signature': sandboxNotices.sign(text, now) }) };
};

test('a signed notice settles the payment once; wrong amounts, old or forged notices are refused', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  await db.insert(provider).values({ id: `pn-${tag}`, name: 'Notice Cars (sample)', service: 'transfer', sample: true });
  const co = (await db.select().from(provider).where(eq(provider.id, `pn-${tag}`)))[0]!;
  const p: Partner = { userId: `pno-${tag}`, email: `pno-${tag}@notice.example`, role: 'owner', company: co };
  const rider = `pn-rider-${tag}`;
  for (const id of [p.userId, rider]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 2 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const of = await sendOffer(db, p, req.id, { total: 41, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
  const b = await holdOffer(db, rider, of.id, { passengerName: 'Rider' });
  const pay = await startPayment(db, rider, b.id, `k-${tag}`);

  // Forged, unsigned and stale notices never reach the payment.
  const ok = { id: `n1-${tag}`, payment: pay.id, outcome: 'succeeded', amountMinor: pay.amountMinor, currency: pay.currency };
  const good = signed(ok);
  expect(() => sandboxNotices.read(new Headers(), good.text)).toThrow(/not signed/);
  expect(() => sandboxNotices.read(good.headers, good.text.replace('succeeded', 'failed'))).toThrow(/does not match/);
  const old = signed(ok, new Date(Date.now() - 10 * 60_000));
  expect(() => sandboxNotices.read(old.headers, old.text)).toThrow(/too old/);

  // The right gateway with the wrong amount is refused and written down.
  const cheap = signed({ ...ok, id: `n0-${tag}`, amountMinor: 100 });
  await expect(takeNotice(db, 'sandbox', sandboxNotices.read(cheap.headers, cheap.text))).rejects.toMatchObject({ status: 409 });
  const refused = await db.select().from(event).where(eq(event.entityId, pay.id));
  expect(refused.some((e) => e.type === 'payment.notice_refused')).toBe(true);
  await expect(takeNotice(db, 'other', sandboxNotices.read(good.headers, good.text))).rejects.toMatchObject({ status: 404 });

  // The real notice settles; the same notice again changes nothing.
  expect(await takeNotice(db, 'sandbox', sandboxNotices.read(good.headers, good.text))).toEqual({ repeat: false });
  expect(await takeNotice(db, 'sandbox', sandboxNotices.read(good.headers, good.text))).toEqual({ repeat: true });
  expect((await db.select().from(payment).where(eq(payment.id, pay.id)))[0]!.status).toBe('succeeded');
  expect((await db.select().from(booking).where(eq(booking.id, b.id)))[0]!.status).toBe('paid');
  // A later "failed" notice for a settled payment does not undo it.
  const late = signed({ ...ok, id: `n2-${tag}`, outcome: 'failed' });
  await takeNotice(db, 'sandbox', sandboxNotices.read(late.headers, late.text));
  expect((await db.select().from(payment).where(eq(payment.id, pay.id)))[0]!.status).toBe('succeeded');
  const types = (await db.select().from(event).where(eq(event.entityId, pay.id))).map((e) => e.type);
  expect(types.filter((t) => t === 'payment.notice')).toHaveLength(2);
  expect(types).toContain('payment.notice_late');

  // Failed first, then a success: nothing is booked from it, and the team sees it to refund.
  const b2 = await holdOffer(db, rider, (await sendOffer(db, p, (await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 3 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 }))).id, { total: 41, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false })).id, { passengerName: 'Rider' });
  const pay2 = await startPayment(db, rider, b2.id, `k2-${tag}`);
  const base = { payment: pay2.id, amountMinor: pay2.amountMinor, currency: pay2.currency };
  const f = signed({ ...base, id: `m1-${tag}`, outcome: 'failed' });
  await takeNotice(db, 'sandbox', sandboxNotices.read(f.headers, f.text));
  const s2 = signed({ ...base, id: `m2-${tag}`, outcome: 'succeeded' });
  await takeNotice(db, 'sandbox', sandboxNotices.read(s2.headers, s2.text));
  expect((await db.select().from(payment).where(eq(payment.id, pay2.id)))[0]!.status).toBe('failed');
  expect((await db.select().from(booking).where(eq(booking.id, b2.id)))[0]!.status).not.toBe('paid');
  expect((await db.select().from(event).where(eq(event.entityId, pay2.id))).map((e) => e.type)).toContain('payment.notice_late');
});

test('the notice address: unknown gateways 404, unsigned notices 401', async ({ request }) => {
  expect((await request.post('/api/v1/payments/notice/stripe', { data: {} })).status()).toBe(404);
  expect((await request.post('/api/v1/payments/notice/sandbox', { data: { id: 'x'.repeat(10) } })).status()).toBe(401);
  const forged = await request.post('/api/v1/payments/notice/sandbox', {
    headers: { 'r2r-signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` },
    data: { id: 'n'.repeat(10), payment: 'p'.repeat(10), outcome: 'succeeded', amountMinor: 1, currency: 'AZN' },
  });
  expect(forged.status()).toBe(401);
});
