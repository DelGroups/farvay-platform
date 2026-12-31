import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import type { Staff } from '@/server/admin/access';
import { changeNote, decideReview, notes, reported, undoReview } from '@/server/admin/content';
import { getDb } from '@/server/db';
import { booking, event, knowledgeNote, provider, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { sendOffer, type Partner } from '@/server/partner/service';
import { companyReviews, writeReview } from '@/server/reviews';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// Content and moderation (ADR 0018), on an in-memory database: a review with contact details or one star is listed for
// the team; taken down, it no longer counts or shows its words to the company; every decision and note change is recorded.
test.skip(({ isMobile }) => isMobile, 'server rules: one size is enough');

test('reported reviews are kept or taken down, and notes change by new versions', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const staff = { member: { id: `m-${tag}` } } as unknown as Staff;
  await db.insert(provider).values({ id: `mod-${tag}`, name: 'Mod Cars (sample)', service: 'transfer', sample: true });
  const company = (await db.select().from(provider).where(eq(provider.id, `mod-${tag}`)))[0]!;
  const p: Partner = { userId: `mo-${tag}`, email: `mo-${tag}@mod.example`, role: 'owner', company };
  const rider = `mod-rider-${tag}`;
  await db.insert(user).values({ id: rider, name: 'Rider', email: `${rider}@example.com`, emailVerified: true });
  await db.insert(user).values({ id: p.userId, name: 'Owner', email: p.email, emailVerified: true });

  const ride = async (stars: number, text: string) => {
    const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 2 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 1 }));
    const of = await sendOffer(db, p, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
    const b = await holdOffer(db, rider, of.id, { passengerName: 'Iris Kahn' });
    await settlePayment(db, (await startPayment(db, rider, b.id, `k-${tag}-${stars}-${text.length}`)).id, 'succeeded');
    await db.update(booking).set({ status: 'completed' }).where(eq(booking.id, b.id));
    await writeReview(db, rider, b.id, { stars, tags: [], carMatched: true, text });
    return b.id;
  };
  const phone = await ride(4, 'Good. Call the driver directly next time on +994 50 000 00 00.');
  const one = await ride(1, 'Late and rude.');
  const fine = await ride(5, 'Calm and kind.');

  const list = await reported(db);
  const ids = list.map((x) => x.id);
  expect(ids).toEqual(expect.arrayContaining([phone, one]));
  expect(ids).not.toContain(fine);
  expect(list.find((x) => x.id === phone)!.why).toMatch(/contact details/);
  expect(JSON.stringify(list)).not.toContain('Iris');

  // Taken down: off the list, out of the rating, and its words are not shown to the company.
  expect((await companyReviews(db, p)).count).toBe(3);
  await decideReview(db, staff, phone, { decision: 'down' });
  await expect(decideReview(db, staff, phone, { decision: 'keep' })).rejects.toMatchObject({ status: 409 });
  await decideReview(db, staff, one, { decision: 'keep' });
  expect((await reported(db)).map((x) => x.id)).not.toEqual(expect.arrayContaining([phone]));
  const seen = await companyReviews(db, p);
  expect(seen.count).toBe(2);
  expect(seen.reviews.find((r) => r.id === phone)).toMatchObject({ text: '', takenDown: true });
  // Undo is only for a decision just made; it puts the review back on the list.
  const fresh = (await reported(db))[0]?.id;
  if (fresh) await expect(undoReview(db, staff, fresh)).rejects.toMatchObject({ status: 409 });
  await undoReview(db, staff, phone);
  expect((await reported(db)).map((x) => x.id)).toContain(phone);
  const types = (await db.select().from(event).where(eq(event.entityId, phone))).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(['review.taken_down', 'review.decision_undone']));

  // Notes: the first notes are empty; a change is a new version, and the newest is what is used.
  const before = await notes(db);
  expect(before.map((n) => n.title)).toEqual(expect.arrayContaining(['Airport to the city', 'Tipping']));
  await changeNote(db, staff, 'baku.tipping', { body: 'Not needed. Rounding up is kind.' });
  await changeNote(db, staff, 'baku.tipping', { body: 'Not expected. Rounding up the fare is kind.' });
  const tip = (await notes(db)).find((n) => n.slug === 'baku.tipping')!;
  expect(tip).toMatchObject({ body: 'Not expected. Rounding up the fare is kind.' });
  expect((await db.select().from(knowledgeNote).where(eq(knowledgeNote.slug, 'baku.tipping'))).length).toBeGreaterThanOrEqual(3);
  await expect(changeNote(db, staff, 'baku.nothing', { body: 'Something long enough.' })).rejects.toMatchObject({ status: 404 });
});

test('notes are for owners and content; written notes are public for agents', async ({ request }) => {
  expect((await request.get('/api/v1/admin/content/notes')).status()).toBe(401);
  expect((await request.get('/api/v1/admin/reported')).status()).toBe(401);
  const k = await request.get('/api/v1/knowledge?city=baku');
  expect(k.status()).toBe(200);
  const j = await k.json();
  expect(j.city).toBe('baku');
  for (const n of j.notes) expect(n.text.length).toBeGreaterThan(0); // empty notes are not shown
});
