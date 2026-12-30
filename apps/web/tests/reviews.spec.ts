import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { booking, event, provider, review, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { sendOffer, type Partner } from '@/server/partner/service';
import { answerReview, companyReviews, myReview, writeReview } from '@/server/reviews';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// Reviews after a ride, on an in-memory database of its own: only the traveller who took the ride writes one, once, after
// it is done; the company sees its own reviews with first name and initial only, and answers each once; nobody else sees any.
test('a traveller reviews a finished ride once, and the company answers once', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const p: Partner = { userId: `va-${tag}`, email: `va-${tag}@rev.example`, role: 'owner', company: await mk(`rev-a-${tag}`) };
  const other: Partner = { userId: `vb-${tag}`, email: `vb-${tag}@rev.example`, role: 'owner', company: await mk(`rev-b-${tag}`) };
  const rider = `rv-rider-${tag}`;
  const stranger = `rv-stranger-${tag}`;
  for (const id of [p.userId, rider, stranger]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });

  const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 2 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const of = await sendOffer(db, p, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
  const b = await holdOffer(db, rider, of.id, { passengerName: 'Anna Weber', passengerPhone: '+994 50 123 45 67' });
  await settlePayment(db, (await startPayment(db, rider, b.id, `k-${tag}`)).id, 'succeeded');

  const good = { stars: 5, tags: ['On time', 'Friendly', 'On time'] as ('On time' | 'Friendly')[], carMatched: true, text: 'Calm and kind.' };
  await expect(writeReview(db, rider, b.id, good)).rejects.toMatchObject({ status: 409, code: 'ride_not_done' }); // not done yet
  await db.update(booking).set({ status: 'completed' }).where(eq(booking.id, b.id)); // the driver's "done" (ride.spec covers it)
  await expect(writeReview(db, stranger, b.id, good)).rejects.toMatchObject({ status: 404 });
  await expect(writeReview(db, rider, b.id, { ...good, stars: 6 })).rejects.toThrow();
  await expect(writeReview(db, rider, b.id, { ...good, tags: ['Fast'] as never })).rejects.toThrow();
  const raced = await Promise.allSettled([writeReview(db, rider, b.id, good), writeReview(db, rider, b.id, { ...good, stars: 1 })]);
  expect(raced.filter((r) => r.status === 'fulfilled')).toHaveLength(1); // once, even twice at the same moment
  expect(await myReview(db, rider, b.id)).toMatchObject({ tags: ['On time', 'Friendly'], carMatched: true });
  await expect(myReview(db, stranger, b.id)).rejects.toMatchObject({ status: 404 });

  // The company sees it with the first name and initial; another company sees nothing.
  const seen = await companyReviews(db, p);
  expect(seen.count).toBe(1);
  expect(seen.reviews[0]).toMatchObject({ id: b.id, by: 'Anna W.', text: 'Calm and kind.', answer: null });
  expect(JSON.stringify(seen)).not.toContain('+994');
  expect(seen.stats).toMatchObject({ completed: 1, offersSent: 1, offersBooked: 1 });
  expect((await companyReviews(db, other)).count).toBe(0);

  // Answer once: a driver may not, another company gets 404, a second answer is refused.
  await expect(answerReview(db, { ...p, role: 'driver' }, b.id, { text: 'Thank you!' })).rejects.toMatchObject({ status: 403 });
  await expect(answerReview(db, other, b.id, { text: 'Thank you!' })).rejects.toMatchObject({ status: 404 });
  expect(await answerReview(db, p, b.id, { text: 'Thank you, Anna!' })).toMatchObject({ answer: 'Thank you, Anna!' });
  await expect(answerReview(db, p, b.id, { text: 'Again' })).rejects.toMatchObject({ status: 409, code: 'already_answered' });
  const types = (await db.select().from(event).where(eq(event.entityId, b.id))).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(['review.written', 'review.answered']));
  expect((await db.select().from(review).where(eq(review.bookingId, b.id))).length).toBe(1);
});
