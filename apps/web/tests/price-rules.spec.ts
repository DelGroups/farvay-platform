import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { CAPACITY_SAMPLE } from '@/lib/transfers';
import { getDb } from '@/server/db';
import { autoPrice, event, offer, partnerCar, provider, user } from '@/server/db/schema';
import { getPriceRules, priceFromRules, rulePrice, savePriceRules, type ReadyCar, type Rule } from '@/server/partner/rules';
import { openRequests, type Partner } from '@/server/partner/service';
import { createRequest, RequestInput } from '@/server/transfers/service';

// A company's price rules (ADR 0035), on an in-memory database of its own so that no other test sees its offers.
const rule = (x: Partial<Rule> = {}): Rule => ({
  id: 'airport',
  name: 'Airport and city',
  on: true,
  from: 'gyd',
  to: 'baku',
  both: true,
  minKm: 0,
  maxKm: 60,
  mode: 'km',
  classes: { 'sedan.comfort': { start: 10, perKm: 0.8, low: 26, fixed: 32 }, 'van.comfort': { start: 16, perKm: 1.1, low: 38, fixed: 45 } },
  returnPct: 10,
  nightPct: 15,
  seat: 5,
  sign: 0,
  days: [0, 1, 2, 3, 4, 5, 6],
  hoursFrom: '',
  hoursUntil: '',
  noticeHours: 2,
  cars: ['car-a'],
  ...x,
});

test('the first rule that fits prices a request, on the server', async () => {
  const camry: ReadyCar = { id: 'car-a', car: 'sedan', level: 'comfort', model: 'Toyota Camry', year: 2023 };
  const now = new Date('2027-01-04T06:00:00Z'); // Monday 10:00 in Baku
  const at = (iso: string) => new Date(iso);
  const req = (x: Record<string, unknown> = {}) => ({
    fromPlace: 'Baku airport',
    toPlace: 'City centre',
    car: 'sedan',
    level: 'comfort',
    people: 2,
    luggage: null,
    childSeats: { baby: 0, toddler: 0, booster: 0 },
    pickupAt: at('2027-01-05T10:00:00Z'), // Tuesday 14:00 in Baku
    ...x,
  });
  const set = { rules: [rule()], daysOff: [] };
  // 23 km: 10 + 0.8 x 23 = 28.4, above never-below 26: 28.
  expect(priceFromRules(set, [camry], req(), CAPACITY_SAMPLE, now)).toMatchObject({ ruleId: 'airport', total: 28, km: 23, car: { id: 'car-a' } });
  // Either way round with "both"; not without it.
  expect(priceFromRules(set, [camry], req({ fromPlace: 'Old City', toPlace: 'GYD' }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 28 });
  expect(priceFromRules({ ...set, rules: [rule({ both: false })] }, [camry], req({ fromPlace: 'Old City', toPlace: 'GYD' }), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  // Night (Baku 23:00) adds 15%, a child seat adds 5, a return is both ways less 10%.
  expect(priceFromRules(set, [camry], req({ pickupAt: at('2027-01-05T19:00:00Z') }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 33 });
  expect(priceFromRules(set, [camry], req({ childSeats: { baby: 0, toddler: 1, booster: 0 } }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 33 });
  expect(priceFromRules(set, [camry], req({ returnAt: at('2027-01-07T10:00:00Z') }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 51 });
  expect(rulePrice(rule({ mode: 'fixed' }), 'sedan.comfort', 23, [false])).toBe(32);
  // Seats are per seat and per leg: two seats on a return = 4 x 5.
  expect(priceFromRules(set, [camry], req({ childSeats: { baby: 1, toddler: 1, booster: 0 } }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 38 });
  expect(priceFromRules(set, [camry], req({ returnAt: at('2027-01-07T10:00:00Z'), childSeats: { baby: 1, toddler: 1, booster: 0 } }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 71 });
  // Night is worked out per leg: a day ride there and a night ride back = (28.4 + 28.4 x 1.15) x 0.9 = 54.9 -> 55.
  expect(priceFromRules(set, [camry], req({ returnAt: at('2027-01-07T19:00:00Z') }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 55 });
  // A night-only rule runs over midnight: 22:00 to 06:00 takes 23:00 and 02:00, not 14:00.
  const nightOnly = { ...set, rules: [rule({ hoursFrom: '22:00', hoursUntil: '06:00' })] };
  expect(priceFromRules(nightOnly, [camry], req({ pickupAt: at('2027-01-05T19:00:00Z') }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 33 });
  expect(priceFromRules(nightOnly, [camry], req({ pickupAt: at('2027-01-05T22:00:00Z') }), CAPACITY_SAMPLE, now)).toMatchObject({ ruleId: 'airport' });
  expect(priceFromRules(nightOnly, [camry], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  // Skipped: a day off, a weekday not in the rule, outside its hours, too little notice, too far, no car of that class or
  // a lower level, too many people, stops or hours, a switched off rule.
  expect(priceFromRules({ ...set, daysOff: [{ day: '2027-01-05', label: 'Service day' }] }, [camry], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'day_off' });
  expect(priceFromRules({ ...set, rules: [rule({ days: [0] })] }, [camry], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules({ ...set, rules: [rule({ hoursFrom: '06:00', hoursUntil: '12:00' })] }, [camry], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules({ ...set, rules: [rule({ noticeHours: 48 })] }, [camry], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules(set, [camry], req({ toPlace: 'Gabala', fromPlace: 'City centre' }), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules(set, [camry], req({ level: 'premium' }), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules(set, [{ ...camry, level: 'economy' }], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules(set, [camry], req({ people: 9 }), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  expect(priceFromRules(set, [camry], req({ stops: [{ at: 'Old City', minutes: 10 }] }), CAPACITY_SAMPLE, now)).toEqual({ skip: 'trip_needs_a_person' });
  expect(priceFromRules({ ...set, rules: [rule({ on: false })] }, [camry], req(), CAPACITY_SAMPLE, now)).toEqual({ skip: 'no_rule_fits' });
  // A comfort car also serves an economy request; "anywhere in Azerbaijan" covers Gabala; the order decides.
  expect(priceFromRules(set, [camry], req({ level: 'economy' }), CAPACITY_SAMPLE, now)).toMatchObject({ total: 28 });
  const far = rule({ id: 'far', from: 'baku', to: 'az', both: false, minKm: 60, maxKm: 450, classes: { 'sedan.comfort': { start: 12, perKm: 0.9, low: 70, fixed: 0 } } });
  expect(priceFromRules({ ...set, rules: [rule(), far] }, [camry], req({ fromPlace: 'City centre', toPlace: 'Gabala' }), CAPACITY_SAMPLE, now)).toMatchObject({ ruleId: 'far', total: 201 });
  const cheap = rule({ id: 'cheap', classes: { 'sedan.comfort': { start: 0, perKm: 0, low: 0, fixed: 20 } }, mode: 'fixed' });
  expect(priceFromRules({ ...set, rules: [cheap, rule()] }, [camry], req(), CAPACITY_SAMPLE, now)).toMatchObject({ ruleId: 'cheap', total: 20 });
});

test('a company saves only its own rules, they price its requests and automatic offers', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const coId = `rules-co-${tag}`;
  const otherId = `rules-other-${tag}`;
  await db.insert(provider).values([
    { id: coId, name: 'Rule Cars (sample)', service: 'transfer', sample: true },
    { id: otherId, name: 'Other Cars (sample)', service: 'transfer', sample: true },
    { id: `rules-hotel-${tag}`, name: 'Rule Hotel (sample)', service: 'hotel', sample: true },
  ]);
  const co = (await db.select().from(provider).where(eq(provider.id, coId)))[0]!;
  const other = (await db.select().from(provider).where(eq(provider.id, otherId)))[0]!;
  const hotel = (await db.select().from(provider).where(eq(provider.id, `rules-hotel-${tag}`)))[0]!;
  const p: Partner = { userId: `owner-${tag}`, email: `owner-${tag}@rules.example`, role: 'owner', company: co };
  const q: Partner = { userId: `owner2-${tag}`, email: `owner2-${tag}@rules.example`, role: 'owner', company: other };
  await db.insert(user).values({ id: p.userId, name: 'Owner', email: p.email, emailVerified: true });
  const carId = `car-${tag}`;
  const otherCar = `car2-${tag}`;
  await db.insert(partnerCar).values([
    { id: carId, providerId: coId, model: 'Toyota Camry, white', plate: `R-${tag}`, year: 2023, car: 'sedan', level: 'comfort', seats: 4, status: 'ready', addedBy: p.userId },
    { id: otherCar, providerId: otherId, model: 'Kia K5, grey', plate: `O-${tag}`, year: 2023, car: 'sedan', level: 'comfort', seats: 4, status: 'ready', addedBy: q.userId },
  ]);

  // Only the office of a transfer company; only its own cars.
  const input = { rules: [rule({ cars: [carId], noticeHours: 0 })], daysOff: [{ day: '2030-01-01', label: 'Holiday' }] };
  await expect(savePriceRules(db, { ...p, role: 'driver' }, input)).rejects.toMatchObject({ status: 403 });
  await expect(savePriceRules(db, { ...p, company: hotel }, input)).rejects.toMatchObject({ status: 422, code: 'not_for_this_service' });
  await expect(savePriceRules(db, p, { ...input, rules: [rule({ cars: [otherCar] })] })).rejects.toMatchObject({ status: 422, code: 'not_your_car' });
  expect(await savePriceRules(db, p, input)).toMatchObject({ rules: [{ id: 'airport', cars: [carId] }], daysOff: [{ day: '2030-01-01' }] });
  // Another company sees only its own (empty) rules.
  expect(await getPriceRules(db, q)).toMatchObject({ rules: [], daysOff: [] });
  // The saved list is kept whole in the history.
  expect((await db.select().from(event).where(eq(event.entityId, coId))).some((e) => e.type === 'price_rules.saved')).toBe(true);

  // A request: the company's list shows the price its rules give; the other company gets none.
  await db.insert(user).values({ id: `rider-${tag}`, name: 'Rider', email: `rider-${tag}@example.com`, emailVerified: true });
  const pickupAt = new Date(Date.now() + 3 * 864e5);
  pickupAt.setUTCHours(10, 0, 0, 0);
  const ask = () =>
    createRequest(db, `rider-${tag}`, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: pickupAt.toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const r1 = await ask();
  expect((await openRequests(db, p)).find((r) => r.id === r1.id)).toMatchObject({ fromRules: { total: 28, ruleId: 'airport', carId } });
  expect((await openRequests(db, q)).find((r) => r.id === r1.id)).toMatchObject({ fromRules: null });

  // Automatic offers: off by default; on, they go out at the rules' price with the car the rule picked.
  expect((await db.select().from(offer).where(eq(offer.requestId, r1.id))).filter((o) => o.providerId === coId)).toEqual([]);
  await db.insert(autoPrice).values({ providerId: coId, on: true, lowSedanMinor: 2000, lowSuvMinor: 3000, lowVanMinor: 3800, perKmMinor: 100, hours: 'all', cars: [], updatedAt: new Date() });
  const r2 = await ask();
  const [auto] = (await db.select().from(offer).where(eq(offer.requestId, r2.id))).filter((o) => o.providerId === coId);
  expect(auto).toMatchObject({ auto: true, totalMinor: 2800, carModel: 'Toyota Camry', carYear: 2023 });
  await db.update(autoPrice).set({ on: false }).where(eq(autoPrice.providerId, coId));
});
