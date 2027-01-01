import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { hotelBooking, provider, review, tourBooking, user } from '@/server/db/schema';
import { trips } from '@/server/me';
import type { Partner } from '@/server/partner/service';
import { companyReviews, myReview, publicReviews, writeReview } from '@/server/reviews';

// Reviews after a tour or a hotel stay (ADR 0045), on an in-memory database of its own: only the traveller who went
// writes one, once, after it is over, and only about a company on Ride2Room; the company and the public see it.
test('a traveller reviews a finished tour and a hotel stay once; nobody else can', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const tourCo = `rk-tour-${tag}`;
  const hotelCo = `rk-hotel-${tag}`;
  await db.insert(provider).values({ id: tourCo, name: 'Kind Tours', service: 'tour', sample: false });
  await db.insert(provider).values({ id: hotelCo, name: 'Kind Hotel', service: 'hotel', sample: false, listing: `rk-h-${tag}`, createdAt: new Date('2027-02-01T00:00:00Z') });
  const me = `rk-me-${tag}`;
  const stranger = `rk-x-${tag}`;
  for (const id of [me, stranger]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });

  const now = new Date('2027-03-10T12:00:00Z');
  const base = { customerId: me, mode: 'private', startAt: '09:00', adults: 2, children: 0, car: 'suv', lang: 'English', bags: { small: 1 }, guestName: 'Anna Weber', freeCancelUntil: now };
  const tourDone = `rk-t1-${tag}`;
  const tourSoon = `rk-t2-${tag}`;
  const group = `rk-t3-${tag}`;
  await db.insert(tourBooking).values([
    { ...base, id: tourDone, ref: `T1${tag}`, tourId: 'gobustan', day: '2027-03-08', status: 'paid', totalMinor: 20000, providerId: tourCo },
    { ...base, id: tourSoon, ref: `T2${tag}`, tourId: 'gobustan', day: '2027-03-12', status: 'paid', totalMinor: 20000, providerId: tourCo },
    { ...base, id: group, ref: `T3${tag}`, tourId: 'gobustan', mode: 'group', day: '2027-03-01', status: 'paid', totalMinor: 9000 },
  ]);
  const stay = `rk-h1-${tag}`;
  const listStay = `rk-h2-${tag}`;
  const hb = { customerId: me, roomId: 'std', rate: 'flex', adults: 2, childAges: [], rooms: 1, breakfast: true, totalMinor: 30000, firstNightMinor: 10000, currency: 'AZN', payAtHotel: false, guestName: 'Anna Weber', status: 'confirmed', dueAt: now, createdAt: new Date('2027-03-01T00:00:00Z') };
  await db.insert(hotelBooking).values([
    { ...hb, id: stay, ref: `H1${tag}`, hotelId: `rk-h-${tag}`, providerId: hotelCo, checkIn: '2027-03-06', checkOut: '2027-03-09' },
    { ...hb, id: listStay, ref: `H2${tag}`, hotelId: 'harbour', checkIn: '2027-03-06', checkOut: '2027-03-09' },
    // Booked before the hotel's company joined: that company did not sell it (no seller saved, ADR 0050).
    { ...hb, id: `rk-h3-${tag}`, ref: `H3${tag}`, hotelId: `rk-h-${tag}`, checkIn: '2027-03-06', checkOut: '2027-03-09', createdAt: new Date('2027-01-15T00:00:00Z') },
  ]);

  const good = { stars: 5, tags: ['Good guide', 'On time'], text: 'A lovely day.' };
  // Not over yet, a group tour with no company, a stranger, a ride's tags on a tour: all refused.
  await expect(writeReview(db, me, tourSoon, good, 'tour', now)).rejects.toMatchObject({ status: 409, code: 'tour_not_done' });
  await expect(writeReview(db, me, group, good, 'tour', now)).rejects.toMatchObject({ status: 409, code: 'no_company_to_review' });
  await expect(writeReview(db, stranger, tourDone, good, 'tour', now)).rejects.toMatchObject({ status: 404 });
  await expect(writeReview(db, me, tourDone, { ...good, tags: ['Clean car'] }, 'tour', now)).rejects.toMatchObject({ status: 400, code: 'invalid_tag' });
  // The tour's id is not a ride's or a hotel stay's.
  await expect(writeReview(db, me, tourDone, good, 'hotel', now)).rejects.toMatchObject({ status: 404 });
  await expect(myReview(db, me, tourDone, 'ride')).rejects.toMatchObject({ status: 404 });

  const raced = await Promise.allSettled([writeReview(db, me, tourDone, good, 'tour', now), writeReview(db, me, tourDone, { ...good, stars: 1 }, 'tour', now)]);
  expect(raced.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(await myReview(db, me, tourDone, 'tour')).toMatchObject({ kind: 'tour', stars: 5, tags: ['Good guide', 'On time'] });
  await expect(myReview(db, stranger, tourDone, 'tour')).rejects.toMatchObject({ status: 404 });

  // A stay at a hotel on Ride2Room, from the check-out day; a list hotel that has not joined has no one to review.
  const stayGood = { stars: 4, tags: ['Quiet', 'Clean'], text: 'Quiet room.' };
  await expect(writeReview(db, me, stay, stayGood, 'hotel', new Date('2027-03-08T12:00:00Z'))).rejects.toMatchObject({ code: 'stay_not_done' });
  await expect(writeReview(db, me, listStay, stayGood, 'hotel', now)).rejects.toMatchObject({ code: 'no_company_to_review' });
  await expect(writeReview(db, me, `rk-h3-${tag}`, stayGood, 'hotel', now)).rejects.toMatchObject({ code: 'no_company_to_review' });
  expect(await writeReview(db, me, stay, stayGood, 'hotel', now)).toMatchObject({ kind: 'hotel', stars: 4 });

  // The companies see their own, with the first name and initial; the public sees them by company or by hotel id.
  const mine = (id: string): Partner => ({ userId: `o-${id}`, email: `o-${id}@rk.example`, role: 'owner', company: { id } as Partner['company'] });
  expect((await companyReviews(db, mine(tourCo))).reviews[0]).toMatchObject({ id: tourDone, kind: 'tour', by: 'Anna W.' });
  expect((await companyReviews(db, mine(hotelCo))).reviews[0]).toMatchObject({ id: stay, kind: 'hotel', by: 'Anna W.' });
  expect((await publicReviews(db, tourCo)).list[0]).toMatchObject({ kind: 'tour', text: 'A lovely day.', sample: false });
  expect((await publicReviews(db, `rk-h-${tag}`)).company.id).toBe(hotelCo);
  expect((await db.select().from(review).where(eq(review.customerId, me))).map((r) => r.kind).sort()).toEqual(['hotel', 'tour']);

  // The account shows which past trips can still be reviewed.
  const t = await trips(db, me, now);
  const by = (id: string) => t.past.find((x) => x.id === id) ?? t.upcoming.find((x) => x.id === id);
  expect(by(tourDone)).toMatchObject({ review: 'done', reviewLink: `/api/v1/tours/bookings/${tourDone}/review` });
  expect(by(stay)).toMatchObject({ review: 'done' });
  expect(by(listStay)!.review).toBeUndefined();
  expect(by(`rk-h3-${tag}`)!.review).toBeUndefined();
  expect(by(group)!.review).toBeUndefined();
  expect(by(tourSoon)!.review).toBeUndefined();
});

test('sample companies show labelled sample words that never count', async () => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tour = await publicReviews(db, 'silk-gate');
  expect(tour.list.length).toBeGreaterThan(0);
  expect(tour.list.every((r) => r.sample && r.by.startsWith('Sample traveller') && r.kind === 'tour')).toBe(true);
  const car = await publicReviews(db, 'caspian');
  expect(car.list[0]).toMatchObject({ sample: true, kind: 'ride', text: expect.stringContaining('Elvin') });
});
