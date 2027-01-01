import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { partnerCar, provider, ride, serviceText, user } from '@/server/db/schema';
import { exportData, purgeDeleted } from '@/server/me';
import { settlePayment, startPayment } from '@/server/payments';
import { addCar, addDriver } from '@/server/partner/fleet';
import { assignRide, moveRide } from '@/server/partner/ride';
import { sendOffer, type Partner } from '@/server/partner/service';
import { plain, toE164 } from '@/server/sms';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// Service-day texts (ADR 0020), on an in-memory database with the stand-in: one text when the driver is given, on the
// way and at the door; never twice; never the code or the price; the full number is not kept; export and delete cover them.
test.skip(({ isMobile }) => isMobile, 'server rules: one size is enough');

test('phone numbers are read the way SMS companies take them', () => {
  expect(toE164('+994 50 123 45 67')).toBe('+994501234567');
  expect(toE164('050 123 45 67')).toBe('+994501234567');
  expect(toE164('0049 151 2345678')).toBe('+491512345678');
  expect(toE164('12345')).toBeNull();
  expect(toE164('')).toBeNull();
  // What a company types goes out under Ride2Room's name: no links, numbers or emails pass.
  expect(plain('Elvin')).toBe('Elvin');
  expect(plain("Toyota Camry 99-CD-518")).toBe('Toyota Camry 99-CD-518');
  expect(plain('Elvin pay cash at bit.ly/x9 or +994 50 111 22 33')).toBe('Elvin pay cash at or');
  expect(plain('Rauf <script> www.evil.example mail@x.io')).toBe('Rauf script');
  expect(plain('Elvin M. pay.co evil.shop x.ai')).toBe('Elvin M.');
});

test('a paid ride sends one text per step to the phone given, with no code and no price', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  await db.insert(provider).values({ id: `sms-${tag}`, name: 'Text Cars (sample)', service: 'transfer', sample: true });
  const co = (await db.select().from(provider).where(eq(provider.id, `sms-${tag}`)))[0]!;
  const p: Partner = { userId: `so-${tag}`, email: `so-${tag}@sms.example`, role: 'owner', company: co };
  const rider = `sms-rider-${tag}`;
  for (const id of [p.userId, rider]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });

  // Each booking is on its own day: the same car and driver cannot be on two rides at once (ADR 0035).
  let days = 1;
  const book = async (phone?: string) => {
    days += 1;
    const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + days * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
    const of = await sendOffer(db, p, req.id, { total: 41, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
    const b = await holdOffer(db, rider, of.id, { passengerName: 'Rider', ...(phone ? { passengerPhone: phone } : {}) });
    await settlePayment(db, (await startPayment(db, rider, b.id, `k-${tag}-${phone ?? 'none'}`)).id, 'succeeded');
    return b;
  };
  const camry = await addCar(db, p, { model: 'Toyota Camry, white', plate: '99-SM-518', year: 2022, car: 'sedan', level: 'comfort' });
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, camry.id));
  const elvin = await addDriver(db, p, { name: 'Elvin Mammadov', about: '' });
  const other = await addDriver(db, p, { name: 'Rauf Aliyev', about: '' });

  const b = await book('+994 50 123 45 67');
  await assignRide(db, p, b.id, { carId: camry.id, driverId: elvin.id });
  await assignRide(db, p, b.id, { carId: camry.id, driverId: other.id }); // a change: no second text
  await moveRide(db, p, b.id, { step: 'on_way' });
  await moveRide(db, p, b.id, { step: 'on_way' }); // the same step again: nothing new
  await moveRide(db, p, b.id, { step: 'arrived' });

  const texts = await db.select().from(serviceText).where(eq(serviceText.bookingId, b.id));
  expect(texts.map((t) => t.kind).sort()).toEqual(['ride_arrived', 'ride_assigned', 'ride_on_way']);
  expect(texts.every((t) => t.status === 'stand_in' && t.toEnding === '67')).toBe(true);
  const { pin } = (await db.select({ pin: ride.pin }).from(ride).where(eq(ride.bookingId, b.id)))[0]!;
  const all = texts.map((t) => t.text).join('\n');
  expect(all).toContain('Elvin');
  expect(all).toContain('99-SM-518');
  expect(all).not.toContain(pin);
  expect(all).not.toMatch(/AZN|(?<![:\d])41(?!\d)/); // the price, not a pickup minute like 11:41
  expect(all).not.toContain('123 45 67');
  expect(JSON.stringify(texts)).not.toContain('501234567');

  // No phone given: no text, and the ride still moves.
  const quiet = await book();
  await assignRide(db, p, quiet.id, { carId: camry.id, driverId: elvin.id });
  expect(await db.select().from(serviceText).where(eq(serviceText.bookingId, quiet.id))).toHaveLength(0);

  // The traveller's export lists them; deleting the account blanks their words.
  expect((await exportData(db, rider)).serviceTexts).toHaveLength(3);
  await db.update(user).set({ deletedAt: new Date(Date.now() - 31 * 864e5) }).where(eq(user.id, rider));
  await purgeDeleted(db);
  const after = await db.select().from(serviceText).where(eq(serviceText.bookingId, b.id));
  expect(after.every((t) => t.text === '' && t.toEnding === '')).toBe(true);
});
