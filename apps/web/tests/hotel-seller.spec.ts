import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { hotelBooking, provider, user } from '@/server/db/schema';
import { answerHotelBooking, hotelBookingsFor } from '@/server/partner/hotel';
import type { Partner } from '@/server/partner/service';

// The company that sold a stay is saved on it (ADR 0050). Only that company sees the stay and answers it; a company
// that takes the same hotel later never gets an earlier guest.
test.skip(({ isMobile }) => isMobile, 'server rules: one size is enough');

test('a hotel company sees only the stays it sold', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const guest = `hs-g-${tag}`;
  await db.insert(user).values({ id: guest, name: guest, email: `${guest}@example.com`, emailVerified: true });
  const now = new Date();
  const row = { customerId: guest, hotelId: 'fig-tree', roomId: 'double', rate: 'flex', checkIn: '2027-05-06', checkOut: '2027-05-09', adults: 2, childAges: [], rooms: 1, breakfast: true, totalMinor: 30000, firstNightMinor: 10000, currency: 'AZN', payAtHotel: false, guestName: 'Anna Weber', status: 'waiting_hotel', dueAt: new Date(now.getTime() + 30 * 6e4) };

  // The first company sold one stay; then it left and a second company took the hotel and sold another.
  const first = `hs-a-${tag}`;
  const second = `hs-b-${tag}`;
  await db.insert(provider).values({ id: first, name: 'Fig Tree (old)', service: 'hotel', sample: false });
  await db.insert(hotelBooking).values({ ...row, id: `hs-1-${tag}`, ref: `HS1${tag}`, providerId: first });
  await db.insert(provider).values({ id: second, name: 'Fig Tree (new)', service: 'hotel', sample: false, listing: 'fig-tree' });
  await db.insert(hotelBooking).values({ ...row, id: `hs-2-${tag}`, ref: `HS2${tag}`, providerId: second });
  // A stay booked while no company had the hotel has no seller.
  await db.insert(hotelBooking).values({ ...row, id: `hs-3-${tag}`, ref: `HS3${tag}`, providerId: null });

  const company = (await db.select().from(provider).where(eq(provider.id, second)))[0]!;
  const owner: Partner = { userId: `hs-o-${tag}`, email: `hs-o-${tag}@hotel.example`, role: 'owner', company };
  const ids = (await hotelBookingsFor(db, owner, now)).map((b) => b.id);
  expect(ids).toEqual([`hs-2-${tag}`]);
  for (const id of [`hs-1-${tag}`, `hs-3-${tag}`]) await expect(answerHotelBooking(db, owner, id, { answer: 'yes' }, now)).rejects.toMatchObject({ status: 404 });
  await db.delete(provider).where(eq(provider.id, second)); // frees the hotel for other runs
});
