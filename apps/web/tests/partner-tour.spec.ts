import { expect, test, type APIRequestContext } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { partnerMember, provider, tourBooking, user } from '@/server/db/schema';
import type { Partner } from '@/server/partner/service';
import { sendTourOffer, tourBookingsFor, tourRequestsFor, TourOfferInput } from '@/server/partner/tour';
import { cancelTourBooking, chooseTourOffer, createTourBooking, getTourBooking, settleTourPayment, TourBookingInput } from '@/server/tours';

// A tour company's side (ADR 0030): it sees private requests with the first name only, sends one price, and once the
// traveller pays sees the full name and pick-up place. Never the email. Other companies and travellers are refused.

const day = (d: number) => new Date(Date.now() + 4 * 36e5 + d * 864e5).toISOString().slice(0, 10);
const offer = { price: 255, includes: { tickets: true, lunch: false, carYear: 2024, langs: ['English'], note: 'Write to me at guide@example.com' } };

test('a tour company answers a private request, wins it, and sees the day once paid', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `ptc-${Date.now()}`;
  const me = `trav-${tag}`;
  await db.insert(user).values({ id: me, name: me, email: `${me}@example.com`, emailVerified: true });
  const company = async (id: string, service: string, role = 'owner'): Promise<Partner> => {
    const [c] = await db.insert(provider).values({ id, name: `Co ${id}`, service, sample: false }).returning();
    await db.insert(partnerMember).values({ id: `${id}-m`, providerId: id, email: `${id}@co.example`, role, addedBy: 'system' });
    return { userId: `u-${id}`, email: `${id}@co.example`, role: role as Partner['role'], company: c! };
  };
  const tours = await company(`tours-${tag}`, 'tour');
  const driver = await company(`cars-${tag}`, 'transfer');
  const viewer = await company(`view-${tag}`, 'tour', 'driver');

  const r = await createTourBooking(
    db,
    me,
    TourBookingInput.parse({ tour: 'gobustan', mode: 'private', day: day(5), adults: 2, car: 'suv', place: 'Hotel on Nizami Street 10', bags: { medium: 2 }, name: 'Sam Lee', email: 'typed@example.com', note: 'We like photos' }),
    `ask-${tag}`,
  );
  const id = r.booking.id;

  // The request shows with the first name only, no place, no email.
  const list = (await tourRequestsFor(db, tours)).requests.find((x) => x.id === id)!;
  expect(list).toMatchObject({ firstName: 'Sam', tour: { id: 'gobustan' }, adults: 2, car: 'suv', lang: 'English', yourOffer: null, note: 'We like photos' });
  expect(JSON.stringify(list)).not.toMatch(/Nizami|typed@|Lee/);

  // Only a tour company's owner or staff can answer; a transfer company cannot see tour requests.
  await expect(tourRequestsFor(db, driver)).rejects.toMatchObject({ status: 403, code: 'not_a_tour_company' });
  await expect(sendTourOffer(db, viewer, id, TourOfferInput.parse(offer))).rejects.toMatchObject({ code: 'role_cannot_offer' });
  await expect(sendTourOffer(db, tours, id, TourOfferInput.parse({ ...offer, includes: { ...offer.includes, langs: ['German'] } }))).rejects.toMatchObject({ code: 'language_needed' });

  const sent = await sendTourOffer(db, tours, id, TourOfferInput.parse(offer));
  expect(sent.offer).toMatchObject({ price: 255, status: 'open' });
  expect(sent.offer.includes).toMatchObject({ note: 'Write to me at [removed]' });
  await expect(sendTourOffer(db, tours, id, TourOfferInput.parse(offer))).rejects.toMatchObject({ status: 409, code: 'already_offered' });
  expect((await tourRequestsFor(db, tours)).requests.find((x) => x.id === id)!.yourOffer).toMatchObject({ price: 255 });

  // The traveller sees the real company beside the samples, chooses it; before paying the company has no booking yet.
  const b = (await getTourBooking(db, me, id)).booking;
  const real = b.offers.find((o) => o.company.id === tours.company.id)!;
  expect(real.company).toMatchObject({ sample: false, name: tours.company.name });
  const c = await chooseTourOffer(db, me, id, real.id, `pick-${tag}`);
  expect((await tourBookingsFor(db, tours)).bookings.find((x) => x.id === id)).toBeUndefined();
  // Once taken, the request is gone from the list and no one else can offer.
  expect((await tourRequestsFor(db, tours)).requests.find((x) => x.id === id)).toBeUndefined();

  await settleTourPayment(db, c.payment.id, 'succeeded');
  const won = (await tourBookingsFor(db, tours)).bookings.find((x) => x.id === id)!;
  expect(won).toMatchObject({ status: 'paid', name: 'Sam Lee', pickUp: 'Hotel on Nizami Street 10', total: 255 });
  expect(JSON.stringify(won)).not.toContain('@');
  // Another tour company never sees it.
  expect((await tourBookingsFor(db, viewer)).bookings.find((x) => x.id === id)).toBeUndefined();

  // Cancelled after paying: the company still sees it, cancelled, with the first name only.
  await cancelTourBooking(db, me, id);
  const gone = (await tourBookingsFor(db, tours)).bookings.find((x) => x.id === id)!;
  expect(gone).toMatchObject({ status: 'cancelled', name: 'Sam', pickUp: null });
  const [row] = await db.select().from(tourBooking).where(eq(tourBooking.id, id));
  expect(row!.status).toBe('cancelled');
});

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
}

test('the tour panel API: the test tour company reads requests; a traveller and a stranger are refused', async ({ playwright, baseURL }, info) => {
  test.skip(info.project.name !== 'laptop', 'runs once');
  const ctx = (ip: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  const tours = await ctx('198.18.5.1');
  const stranger = await ctx('198.18.5.2');
  expect((await tours.get('/api/v1/partner/tour/requests')).status()).toBe(401);
  await signIn(tours, 'owner@demo-tours.example');
  expect((await (await tours.get('/api/v1/partner/me')).json()).company).toMatchObject({ service: 'tour', sample: true });
  const res = await tours.get('/api/v1/partner/tour/requests');
  expect(res.status()).toBe(200);
  expect(Array.isArray((await res.json()).requests)).toBe(true);
  expect((await tours.get('/api/v1/partner/tour/bookings')).status()).toBe(200);
  await signIn(stranger, `stranger-tour-${Date.now()}@example.com`);
  expect((await stranger.get('/api/v1/partner/tour/requests')).status()).toBe(403);
  const post = await stranger.post('/api/v1/partner/tour/requests/nope/offers', { headers: { 'Idempotency-Key': `k-${Date.now()}-x` }, data: offer });
  expect(post.status()).toBe(403);
});
