import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { offer, payment, provider, user, wayOffer } from '@/server/db/schema';
import { myOffers, type Partner } from '@/server/partner/service';
import { settlePayment } from '@/server/payments';
import { settleHotelPayment } from '@/server/hotels/service';
import { cancelBooking, holdOffer } from '@/server/transfers/service';
import { createTrip, TripInput } from '@/server/trips';
import { bookTrip, groupForCheckout, sendWayOffer, splitWhole, tripOffers, wayRequests, withdrawWayOffer } from '@/server/way';

// Offers on the trip plan and one company's price for the whole way (ADR 0040), on an in-memory database of its own.
test('a company prices the whole trip, the traveller takes it with a hotel on one payment, and one ride cancelled gives back only its share', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `way-${Date.now()}`;
  const me = `me-${tag}`;
  const other = `other-${tag}`;
  for (const id of [me, other]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const coId = `way-co-${tag}`;
  await db.insert(provider).values({ id: coId, name: 'Whole Way Cars', service: 'transfer', sample: false });
  const [co] = await db.select().from(provider).where(eq(provider.id, coId));
  const p: Partner = { userId: `owner-${tag}`, email: `owner-${tag}@way.example`, role: 'owner', company: co! };
  const hotelCo: Partner = { ...p, company: { ...co!, id: 'north-wind', service: 'hotel' } };

  expect(splitWhole(100, [30, 50])).toEqual([38, 62]);
  expect(splitWhole(10, [0, 0, 0])).toEqual([4, 3, 3]);

  const day = (d: number) => new Date(Date.now() + 4 * 36e5 + d * 864e5).toISOString().slice(0, 10);
  const t = await createTrip(
    db,
    me,
    TripInput.parse({
      adults: 2,
      car: 'sedan',
      level: 'comfort',
      luggage: { cabin: 1, medium: 1, large: 0, xl: 0, special: [] },
      rides: [
        { from: 'gyd', to: 'baku', day: day(5), at: '14:30', k: 'r0' },
        { from: 'baku', to: 'gabala', day: day(7), k: 'r1' },
      ],
      stays: [{ town: 'baku', checkIn: day(5), checkOut: day(7), level: 'mid', k: 'h0' }],
    }),
  );

  // The company sees the trip as one whole way, with both parts.
  const list = await wayRequests(db, p);
  const w0 = list.find((x) => x.tripId === t.id)!;
  expect(w0.parts).toHaveLength(2);
  expect(w0.wayLessPercent).toBe(10);
  await expect(wayRequests(db, { ...p, role: 'driver' })).rejects.toMatchObject({ status: 403 });
  await expect(wayRequests(db, hotelCo)).rejects.toMatchObject({ status: 422 });

  // Shares must add up; the luggage must be seen.
  const [a, b] = w0.parts.map((x) => x.id) as [string, string];
  const base = { carModel: 'Toyota Camry', carYear: 2023, note: '', luggageChecked: true as const };
  await expect(sendWayOffer(db, p, t.id, { ...base, total: 100, shares: { [a]: 30, [b]: 60 } })).rejects.toMatchObject({ code: 'shares_not_adding_up' });
  await expect(sendWayOffer(db, p, t.id, { ...base, total: 1 })).rejects.toMatchObject({ code: 'share_too_small' });
  await expect(sendWayOffer(db, p, t.id, { ...base, total: 100, carYear: 2015 })).rejects.toMatchObject({ code: 'car_too_old' });
  const sent = await sendWayOffer(db, p, t.id, { ...base, total: 100, shares: { [a]: 35, [b]: 65 }, single: { [a]: 40, [b]: 70 } });
  expect(Date.parse(sent.expiresAt)).toBeLessThanOrEqual(Date.now() + 48 * 3600e3 + 1000); // prices hold 2 days
  // A new whole-way price replaces the old one.
  const again = await sendWayOffer(db, p, t.id, { ...base, total: 96, shares: { [a]: 34, [b]: 62 }, single: { [a]: 40, [b]: 70 } });
  expect((await db.select().from(wayOffer).where(eq(wayOffer.id, sent.id)))[0]!.status).toBe('withdrawn');

  // The traveller sees it on the plan, with a share per part; their own single prices sit on each ride.
  const later = new Date(Date.now() + 3 * 3600e3);
  const seen = await tripOffers(db, me, t.id, later);
  expect(seen.way).toHaveLength(1);
  expect(seen.way[0]).toMatchObject({ id: again.id, co: 'Whole Way Cars', az: 96, sh: { r0: 34, r1: 62 } });
  expect((seen.parts.r0 as { co: string; az: number }[]).some((o) => o.co === 'Whole Way Cars' && o.az === 40)).toBe(true);
  // Another person's trip does not exist for them.
  await expect(tripOffers(db, other, t.id)).rejects.toMatchObject({ status: 404 });
  await expect(bookTrip(db, other, t.id, { parts: [], way: again.id, passengerName: 'X Y', passengerPhone: '+44 7700 900123' }, `o-${tag}`, later)).rejects.toMatchObject({ status: 404 });
  // Another company cannot take this company's price back.
  await db.insert(provider).values({ id: `${coId}-2`, name: 'Other Cars', service: 'transfer', sample: false });
  const [co2] = await db.select().from(provider).where(eq(provider.id, `${coId}-2`));
  await expect(withdrawWayOffer(db, { ...p, company: co2! }, again.id)).rejects.toMatchObject({ status: 404 });

  // A part of the whole way cannot be taken alone.
  const [share] = await db.select().from(offer).where(eq(offer.wayOfferId, again.id));
  await expect(holdOffer(db, me, share!.id, {}, later)).rejects.toMatchObject({ code: 'way_part' });

  // The whole way and a hotel, held together, on one payment page.
  const hotel = (seen.parts.h0 as { id: string; az: number }[] | undefined)?.[0];
  expect(hotel).toBeTruthy(); // Baku hotels answered the stay's price request
  const made = await bookTrip(db, me, t.id, { parts: hotel ? [{ k: 'h0', id: hotel.id }] : [], way: again.id, passengerName: 'Sam Lee', passengerPhone: '+44 7700 900123' }, `k-${tag}`, later);
  expect(made.bookings.filter((x) => x.kind === 'car').map((x) => x.total).sort()).toEqual([34, 62]);
  expect(made.continueUrl).toBe(`/pay/sandbox/group/${made.group}`);
  expect(await groupForCheckout(db, other, made.group)).toBeNull();
  const g = (await groupForCheckout(db, me, made.group))!;
  expect(g.cars).toHaveLength(2);
  expect(g.hotels).toHaveLength(1);
  // The company cannot take the price back while the traveller pays.
  await expect(withdrawWayOffer(db, p, again.id, later)).rejects.toMatchObject({ code: 'offer_taken' });
  // Nor replace it with a new price.
  await expect(sendWayOffer(db, p, t.id, { ...base, total: 90 }, later)).rejects.toMatchObject({ code: expect.stringMatching(/^(offer_taken|trip_not_found)$/) });
  // The way is taken only once every part is paid.
  await settlePayment(db, g.cars[0]!.p.id, 'succeeded', later);
  expect((await db.select().from(wayOffer).where(eq(wayOffer.id, again.id)))[0]!.status).toBe('active');
  for (const { p: pay } of g.cars.slice(1)) await settlePayment(db, pay.id, 'succeeded', later);
  await settleHotelPayment(db, g.hotels[0]!.p.id, 'succeeded', later);

  const after = await tripOffers(db, me, t.id, later);
  expect(after.wdone).toBe(again.id);
  expect(Object.keys(after.done)).toEqual(expect.arrayContaining(['r0', 'r1', 'h0']));
  expect((await db.select().from(wayOffer).where(eq(wayOffer.id, again.id)))[0]!.status).toBe('taken');
  // The company's won rides list both parts, marked as part of a whole trip.
  const won = (await myOffers(db, p, later)).filter((o) => o.status === 'taken');
  expect(won.map((o) => o.total).sort()).toEqual([34, 62]);
  expect(won.every((o) => o.wholeTrip)).toBe(true);

  // Cancelling one ride (free until 24 h before) gives back only that ride's share.
  const first = g.cars.find((c) => c.b.totalMinor === 3400)!;
  const out = await cancelBooking(db, me, first.b.id, later);
  expect(out.refundMinor).toBe(3400);
  const pays = await db.select().from(payment).where(eq(payment.groupId, made.group));
  expect(pays.find((x) => x.bookingId === first.b.id)!.status).toBe('refunded');
  expect(pays.find((x) => x.bookingId !== first.b.id)!.status).toBe('succeeded');
});
