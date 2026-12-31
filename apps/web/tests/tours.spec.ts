import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { sampleSold, tourById } from '@/lib/tours';
import { getDb } from '@/server/db';
import { event, tourBooking, tourOffer, tourPayment, user } from '@/server/db/schema';
import { purgeDeleted } from '@/server/me';
import {
  cancelTourBooking,
  chooseTourOffer,
  createTourBooking,
  getTourBooking,
  listTours,
  settleTourPayment,
  tourOnDay,
  TourBookingInput,
} from '@/server/tours';

// Tours from Baku (ADR 0027), on an in-memory database of its own.
const day = (d: number) => new Date(Date.now() + 4 * 36e5 + d * 864e5).toISOString().slice(0, 10);
/** The next day from `from` on that is in the given months (1-12). */
function dayIn(months: number[], from = 2) {
  for (let i = from; i < 400; i++) if (months.includes(Number(day(i).slice(5, 7)))) return day(i);
  throw new Error('no day');
}

test('a seat in a small group: fixed price, children half, seats counted, cancelled in time with all the money back', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `tour-${Date.now()}`;
  const me = `me-${tag}`;
  const other = `other-${tag}`;
  for (const id of [me, other]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });

  expect(listTours().tours).toHaveLength(8);
  // Khinalig: the road is closed by snow from December to March.
  const winter = dayIn([1, 2]);
  expect((await tourOnDay(db, 'khinalig', winter)).open).toBe(false);
  const d = day(20);
  const g = await tourOnDay(db, 'gobustan', d);
  const sold = sampleSold(tourById('gobustan')!, d);
  expect(g.group).toMatchObject({ goes: true, seatsLeft: 16 - sold, goesWith: 4 });

  const base = { tour: 'gobustan', mode: 'group', day: d, adults: 2, children: 1, bags: { none: true }, name: 'Alex Morgan', email: 'alex@example.com' };
  const book = (x: Record<string, unknown>, who = me, k = `${Math.random()}`) => createTourBooking(db, who, TourBookingInput.parse({ ...base, ...x }), k);
  await expect(book({ bags: {} })).rejects.toMatchObject({ status: 422, code: 'bags_needed' }); // bags are never left unsaid
  await expect(book({ bags: { medium: 3, large: 2 } })).rejects.toMatchObject({ status: 422, code: 'bags_too_many' });
  await expect(book({ bags: { sport: 1 } })).rejects.toMatchObject({ code: 'bags_too_many' });
  await expect(book({ car: 'van' })).rejects.toMatchObject({ code: 'private_only_fields' });
  await expect(book({ tour: 'ganja', day: dayIn([5, 6]) })).rejects.toMatchObject({ code: 'no_group' });
  await expect(book({ expectedTotal: 100 })).rejects.toMatchObject({ status: 409, code: 'price_changed' });
  await expect(book({ day: day(0) })).rejects.toMatchObject({ code: 'not_bookable' });

  // 45 AZN an adult, children half (23).
  const r = await book({ expectedTotal: 113, bags: { cabin: 2, medium: 1 } });
  expect(r.booking).toMatchObject({ status: 'awaiting_payment', total: 113, meet: expect.stringContaining('railway station') });
  expect(r.payment!.amountMinor).toBe(11300);
  expect((await tourOnDay(db, 'gobustan', d)).group!.seatsLeft).toBe(16 - sold - 3);
  // The last seats cannot go twice.
  const left = 16 - sold - 3;
  await expect(book({ adults: Math.min(16, left + 1), children: 0, bags: { none: true } }, other)).rejects.toMatchObject({ status: 409, code: 'not_enough_seats' });

  // Someone else sees nothing of it.
  await expect(getTourBooking(db, other, r.booking.id)).rejects.toMatchObject({ status: 404 });
  await expect(cancelTourBooking(db, other, r.booking.id)).rejects.toMatchObject({ status: 404 });

  await settleTourPayment(db, r.payment!.id, 'succeeded');
  expect((await getTourBooking(db, me, r.booking.id)).booking.status).toBe('paid');
  const c = await cancelTourBooking(db, me, r.booking.id);
  expect(c.refund).toBe(113);
  expect((await db.select().from(tourPayment).where(eq(tourPayment.id, r.payment!.id)))[0]!.status).toBe('refunded');
  expect((await tourOnDay(db, 'gobustan', d)).group!.seatsLeft).toBe(16 - sold);

  // Past the free time: it can still be cancelled, with nothing back. Once started, not at all.
  const late = await book({ bags: { none: true } });
  await settleTourPayment(db, late.payment!.id, 'succeeded');
  const until = new Date(late.booking.freeCancelUntil);
  expect(until.getTime()).toBe(new Date(`${d}T09:00:00+04:00`).getTime() - 24 * 3600e3);
  await expect(cancelTourBooking(db, me, late.booking.id, new Date(`${d}T09:30:00+04:00`))).rejects.toMatchObject({ status: 409, code: 'tour_started' });
  const kept = await cancelTourBooking(db, me, late.booking.id, new Date(until.getTime() + 3600e3));
  expect(kept.refund).toBe(0);
  expect((await db.select().from(tourPayment).where(eq(tourPayment.id, late.payment!.id)))[0]!.status).toBe('captured');

  // Not paid in time: the seats go back.
  const slow = await book({ bags: { none: true } });
  const after = new Date(Date.now() + 16 * 60_000);
  expect((await getTourBooking(db, me, slow.booking.id, after)).booking.status).toBe('expired');
  expect((await settleTourPayment(db, slow.payment!.id, 'succeeded', after)).status).toBe('refunded');
  expect((await db.select().from(event).where(eq(event.entityId, slow.booking.id))).map((e) => e.type)).toEqual(['tour.booked_group', 'tour.expired']);
});

test('a private tour: companies answer, the traveller chooses one and pays; the others close', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `ptour-${Date.now()}`;
  const me = `me-${tag}`;
  const other = `other-${tag}`;
  for (const id of [me, other]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const d = dayIn([5, 6, 7, 8, 9]);
  const base = { tour: 'khinalig', mode: 'private', day: d, adults: 2, children: 0, car: 'suv', place: 'Hotel on Nizami Street', bags: { medium: 2 }, name: 'Sam Lee', email: 'sam@example.com' };
  const ask = (x: Record<string, unknown>, who = me) => createTourBooking(db, who, TourBookingInput.parse({ ...base, ...x }), `${Math.random()}`);
  await expect(ask({ adults: 4 })).rejects.toMatchObject({ status: 422, code: 'over_capacity' }); // the guide takes a seat in the SUV
  await expect(ask({ adults: 7, car: undefined })).rejects.toMatchObject({ code: 'too_many_people' });
  await expect(ask({ bags: { xl: 3 } })).rejects.toMatchObject({ code: 'bags_too_many' });
  await expect(ask({ place: undefined })).rejects.toMatchObject({ code: 'place_needed' });
  await expect(ask({ day: dayIn([1, 2]) })).rejects.toMatchObject({ code: 'not_bookable' });
  // Four people without a car chosen: the van.
  expect((await ask({ adults: 4, car: undefined, bags: { none: true } })).booking.car).toBe('van');

  const r = await ask({ shift: 60, note: 'Call me on +994 50 123 45 67 please' });
  const b = r.booking;
  expect(b).toMatchObject({ status: 'asking', start: '08:00', total: null });
  expect(b.offers).toHaveLength(3);
  expect(b.offers.every((o) => o.company.sample && o.status === 'open')).toBe(true);
  const [row] = await db.select().from(tourBooking).where(eq(tourBooking.id, b.id));
  expect(row!.note).toBe('Call me on [removed] please'); // contact goes through Ride2Room
  await expect(chooseTourOffer(db, other, b.id, b.offers[0]!.id, 'k1')).rejects.toMatchObject({ status: 404 });

  const pick = b.offers[1]!;
  const c = await chooseTourOffer(db, me, b.id, pick.id, `choose-${tag}`);
  expect(c.booking).toMatchObject({ status: 'awaiting_payment', total: pick.price, company: pick.company.name });
  expect(c.payment.amountMinor).toBe(pick.price * 100);
  // The same key answers the same; another offer cannot be chosen meanwhile.
  expect((await chooseTourOffer(db, me, b.id, pick.id, `choose-${tag}`)).payment.id).toBe(c.payment.id);
  await expect(chooseTourOffer(db, me, b.id, b.offers[0]!.id, 'k2')).rejects.toMatchObject({ status: 409, code: 'not_asking' });

  // Not paid in 15 minutes: back to the offers, all open again.
  const after = new Date(Date.now() + 16 * 60_000);
  const back = (await getTourBooking(db, me, b.id, after)).booking;
  expect(back.status).toBe('asking');
  expect(back.offers.filter((o) => o.status === 'open')).toHaveLength(3);
  const c2 = await chooseTourOffer(db, me, b.id, pick.id, `choose2-${tag}`, after);
  await settleTourPayment(db, c2.payment.id, 'succeeded', after);
  const paid = (await getTourBooking(db, me, b.id, after)).booking;
  expect(paid.status).toBe('paid');
  const offers = await db.select().from(tourOffer).where(eq(tourOffer.bookingId, b.id));
  expect(offers.filter((o) => o.status === 'taken')).toHaveLength(1);
  expect(offers.filter((o) => o.status === 'not_taken')).toHaveLength(2);

  // Deleting the account wipes the words and contact on the booking after 30 days.
  await db.update(user).set({ deletedAt: new Date(Date.now() - 31 * 864e5) }).where(eq(user.id, me));
  await purgeDeleted(db);
  const [gone] = await db.select().from(tourBooking).where(eq(tourBooking.id, b.id));
  expect(gone).toMatchObject({ guestName: 'Deleted', guestEmail: null, place: null, note: null });
});
