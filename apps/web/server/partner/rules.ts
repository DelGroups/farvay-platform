import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { capacityOf, CARS, CLASSES, findRoad, LEVELS, overCapacity, placeId, type CapacityTable, type CarType, type Level } from '@/lib/transfers';
import { plainTrip } from '@/lib/trip';
import type { Db } from '../db';
import { partnerCar, priceRules, type AutoCar, type transferRequest } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import { LEVEL_YEAR, type Partner } from './service';

/*
 * A transfer company's price rules (ADR 0035, the new partner panel's "Prices"). The company writes rules; the server
 * puts a price on every request from them, ready to send, and sends it by itself only when the company turned on
 * automatic offers (and Ride2Room's own switch allows it, ADR 0012).
 *
 * The first rule in the company's order that fits gives the price. A rule fits when it is on, the trip's two ends are in
 * its areas (either way round if it says so), the road's kilometres are within its range, the day and the pickup hour
 * are within its days and hours, the pickup is at least its notice away, the day is not one of the company's days off,
 * and one of its cars is ready, of the asked type, at least the asked level, and takes the people and the bags.
 *
 * The price, in whole AZN (see rulePrice): per leg the class's fixed price, or the larger of "never below" and start +
 * km x per km, with the night % on a leg that starts at night; a return is both legs less the return %; each child seat
 * adds the seat price on each leg; rounded once. The name sign price is kept but applied only once the traveller can
 * ask for a sign. No rule fits: the company types the price.
 */

export const AREAS = ['gyd', 'baku', 'abs', 'az'] as const;
export type Area = (typeof AREAS)[number];

/** Which area each known place is in: the airport, the city, the Absheron peninsula, or further. */
const PLACE_AREA: Record<string, Area> = { gyd: 'gyd', 'city-centre': 'baku', 'sea-breeze': 'abs', gobustan: 'az', gabala: 'az', shahdag: 'az' };
export const areaOf = (place: string): Area | null => {
  const id = placeId(place);
  return id ? (PLACE_AREA[id] ?? null) : null;
};
/** A rule's area covers a place: the same area, "anywhere in Azerbaijan", or Absheron (which holds the city and the airport). */
const covers = (rule: Area, place: Area) => rule === place || rule === 'az' || (rule === 'abs' && place !== 'az');

export const CLASS_KEYS = (Object.keys(CLASSES) as CarType[]).flatMap((car) => (Object.keys(CLASSES[car]) as Level[]).map((level) => `${car}.${level}`));
const LEVEL_RANK: Record<Level, number> = { economy: 1, comfort: 2, premium: 3 };

const Money = z.number().int().min(0).max(10000);
const ClassPrice = z.object({ start: Money, perKm: z.number().min(0).max(100), low: Money, fixed: Money }).strict();
const Time = z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]);

export const Rule = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    name: z.string().trim().max(40),
    on: z.boolean(),
    from: z.enum(AREAS),
    to: z.enum(AREAS),
    both: z.boolean(),
    minKm: z.number().int().min(0).max(2000),
    maxKm: z.number().int().min(0).max(2000),
    mode: z.enum(['km', 'fixed']),
    classes: z.record(z.string(), ClassPrice),
    returnPct: z.number().int().min(0).max(50),
    nightPct: z.number().int().min(0).max(100),
    seat: Money,
    sign: Money,
    /** 0 is Monday. */
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    hoursFrom: Time,
    hoursUntil: Time,
    noticeHours: z.number().int().min(0).max(168),
    /** The company's own car ids. */
    cars: z.array(z.string().min(1).max(60)).max(100),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.maxKm < r.minKm) ctx.addIssue({ code: 'custom', path: ['maxKm'], message: 'The longest trip must be at least the shortest.' });
    for (const k of Object.keys(r.classes)) if (!CLASS_KEYS.includes(k)) ctx.addIssue({ code: 'custom', path: ['classes', k], message: `No such car class: ${k}.` });
    if (new Set(r.days).size !== r.days.length) ctx.addIssue({ code: 'custom', path: ['days'], message: 'A day is listed twice.' });
    if (r.hoursFrom && r.hoursUntil && r.hoursUntil === r.hoursFrom) ctx.addIssue({ code: 'custom', path: ['hoursUntil'], message: 'Rides until must differ from rides from.' });
  });
export type Rule = z.infer<typeof Rule>;

export const RulesInput = z
  .object({
    rules: z.array(Rule).max(30),
    daysOff: z
      .array(z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), label: z.string().trim().max(40) }).strict())
      .max(100),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (new Set(v.rules.map((r) => r.id)).size !== v.rules.length) ctx.addIssue({ code: 'custom', path: ['rules'], message: 'Two rules have the same id.' });
  });
export type RulesInput = z.infer<typeof RulesInput>;

function office(p: Partner) {
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'Price rules are for transfer companies.');
  if (p.role !== 'owner' && p.role !== 'staff') throw new ApiError(403, 'role_cannot_offer', 'Only the owner or office staff can set prices.');
}

/** The saved rules, read again through the schema: a row that no longer parses gives no rules rather than a wrong price. */
function parsed(row: typeof priceRules.$inferSelect | undefined): RulesInput & { updatedAt: string | null } {
  if (!row) return { rules: [], daysOff: [], updatedAt: null };
  const ok = RulesInput.safeParse({ rules: row.rules, daysOff: row.daysOff });
  return ok.success ? { ...ok.data, updatedAt: row.updatedAt.toISOString() } : { rules: [], daysOff: [], updatedAt: row.updatedAt.toISOString() };
}

export async function loadRules(db: Db, providerId: string) {
  const [row] = await db.select().from(priceRules).where(eq(priceRules.providerId, providerId));
  return parsed(row);
}

export async function getPriceRules(db: Db, p: Partner) {
  office(p);
  return loadRules(db, p.company.id);
}

export async function savePriceRules(db: Db, p: Partner, input: RulesInput, now = new Date()) {
  office(p);
  // A rule may name only the company's own cars that are still listed.
  const own = new Set(
    (await db.select({ id: partnerCar.id, status: partnerCar.status }).from(partnerCar).where(eq(partnerCar.providerId, p.company.id)))
      .filter((c) => c.status !== 'removed')
      .map((c) => c.id),
  );
  for (const r of input.rules) for (const c of r.cars) if (!own.has(c)) throw new ApiError(422, 'not_your_car', `Rule "${r.name || r.id}" names a car that is not on your list.`);
  const daysOff = [...new Map(input.daysOff.map((d) => [d.day, d])).values()].sort((a, b) => a.day.localeCompare(b.day));
  await db.transaction(async (tx) => {
    await tx
      .insert(priceRules)
      .values({ providerId: p.company.id, rules: input.rules, daysOff, updatedAt: now })
      .onConflictDoUpdate({ target: priceRules.providerId, set: { rules: input.rules, daysOff, updatedAt: now } });
    await record(tx, 'price_rules', p.company.id, 'price_rules.saved', `user:${p.userId}`, { rules: input.rules, daysOff });
  });
  return loadRules(db, p.company.id);
}

/* ---------- the price ---------- */

export type ReadyCar = { id: string; car: CarType; level: Level; model: string; year: number };

export async function readyCars(db: Db, providerId: string): Promise<ReadyCar[]> {
  return (await db.select().from(partnerCar).where(eq(partnerCar.providerId, providerId)))
    .filter((c) => c.status === 'ready' && c.providerId === providerId) // only this company's own cars, for its automatic offers (ADR 0048)
    .map((c) => ({ id: c.id, car: c.car as CarType, level: c.level as Level, model: c.model.split(',')[0]!.trim(), year: c.year }));
}

type Req = Pick<typeof transferRequest.$inferSelect, 'fromPlace' | 'toPlace' | 'car' | 'level' | 'people' | 'luggage' | 'childSeats' | 'pickupAt'> &
  Partial<Pick<typeof transferRequest.$inferSelect, 'kind' | 'returnAt' | 'stops'>>;

const baku = (d: Date) => new Date(d.getTime() + 4 * 3600e3);
const hhmm = (d: Date) => baku(d).toISOString().slice(11, 16);

/**
 * One rule's price for one class, seats included. Each leg is priced on its own (a night leg adds the night %), a return
 * trip takes the return % off the sum of both legs, child seats are per seat and per leg, and the total is rounded once.
 * Exported for the tests and for the panel's "Try it".
 */
export function rulePrice(
  rule: Pick<Rule, 'mode' | 'classes' | 'nightPct' | 'returnPct' | 'seat'>,
  cls: string,
  km: number,
  nights: boolean[],
  seats = 0,
) {
  const p = rule.classes[cls];
  if (!p || !nights.length) return null;
  const one = rule.mode === 'fixed' ? p.fixed : Math.max(p.low, p.start + p.perKm * km);
  if (!one) return null;
  let z = nights.reduce((a, night) => a + one * (night ? 1 + rule.nightPct / 100 : 1), 0);
  if (nights.length > 1) z *= 1 - rule.returnPct / 100;
  return Math.round(z + seats * rule.seat * nights.length);
}

/** Inside a rule's hours. A window that ends before it starts (22:00 to 06:00) runs over midnight. */
export function inHours(at: string, from?: string | null, until?: string | null) {
  if (from && until && until < from) return at >= from || at <= until;
  return !((from && at < from) || (until && at > until));
}

/** The price the company's rules put on a request, with the rule and the car, or why there is none. */
export function priceFromRules(
  set: Pick<RulesInput, 'rules' | 'daysOff'>,
  cars: ReadyCar[],
  r: Req,
  cap: CapacityTable,
  now = new Date(),
): { skip: string } | { ruleId: string; car: ReadyCar; total: number; km: number } {
  if (!set.rules.length) return { skip: 'no_rules' };
  const shape = { kind: r.kind ?? 'transfer', returnAt: r.returnAt ?? null, stops: r.stops ?? [] };
  // Hours and stops are priced by a person; a return trip is two of the same road.
  if (shape.kind !== 'transfer' || shape.stops.length) return { skip: 'trip_needs_a_person' };
  const back = !!shape.returnAt;
  const road = findRoad(r.fromPlace, r.toPlace);
  const a = areaOf(r.fromPlace),
    b = areaOf(r.toPlace);
  if (!road || !a || !b) return { skip: 'unknown_road' };
  const day = baku(r.pickupAt).toISOString().slice(0, 10);
  if (set.daysOff.some((d) => d.day === day)) return { skip: 'day_off' };
  const weekday = (baku(r.pickupAt).getUTCDay() + 6) % 7;
  const at = hhmm(r.pickupAt);
  const isNight = (d: Date) => {
    const t = hhmm(d);
    return t < '06:00' || t >= '22:00';
  };
  // Each leg has its own night: the way there from the pickup time, the way back from the return time.
  const nights = back ? [isNight(r.pickupAt), isNight(shape.returnAt!)] : [isNight(r.pickupAt)];
  const want = r.level as Level;
  const seats = r.childSeats as { baby: number; toddler: number; booster: number };
  const seatCount = seats.baby + seats.toddler + seats.booster;
  for (const rule of set.rules) {
    if (!rule.on) continue;
    if (!((covers(rule.from, a) && covers(rule.to, b)) || (rule.both && covers(rule.from, b) && covers(rule.to, a)))) continue;
    if (road.km < rule.minKm || road.km > rule.maxKm) continue;
    if (!rule.days.includes(weekday)) continue;
    if (!inHours(at, rule.hoursFrom, rule.hoursUntil)) continue;
    if (r.pickupAt.getTime() - now.getTime() < rule.noticeHours * 3600e3) continue;
    const car = cars
      .filter((c) => rule.cars.includes(c.id) && c.car === r.car && LEVEL_RANK[c.level] >= LEVEL_RANK[want] && c.year >= (LEVEL_YEAR[want] ?? 2018))
      .filter((c) => {
        const limit = capacityOf(cap, c.car, c.level);
        return limit && !overCapacity(limit, c.car, `${LEVELS[c.level].name} ${CARS[c.car].name}`, r.people, r.luggage ?? null);
      })
      .sort((x, y) => LEVEL_RANK[x.level] - LEVEL_RANK[y.level] || y.year - x.year)[0];
    if (!car) continue;
    const total = rulePrice(rule, `${car.car}.${car.level}`, road.km, nights, seatCount);
    if (!total) continue;
    return { ruleId: rule.id, car, total, km: road.km };
  }
  return { skip: 'no_rule_fits' };
}

/** The same decision for automatic offers: only a plain one-way trip, and nothing the company has not said it can do. */
export function autoFromRules(
  set: Pick<RulesInput, 'rules' | 'daysOff'>,
  cars: ReadyCar[],
  r: Req & Pick<typeof transferRequest.$inferSelect, 'needs'>,
  cap: CapacityTable,
  now = new Date(),
): { skip: string } | { car: AutoCar; total: number; km: number } {
  if (!plainTrip({ kind: r.kind ?? 'transfer', returnAt: r.returnAt ?? null, stops: r.stops ?? [] })) return { skip: 'trip_needs_a_person' };
  if (r.needs.length) return { skip: 'needs' };
  if (r.luggage?.special.some((i) => i.kind === 'other')) return { skip: 'luggage_needs_a_look' };
  const d = priceFromRules(set, cars, r, cap, now);
  if ('skip' in d) return d;
  return { car: { car: d.car.car, level: d.car.level, model: d.car.model, year: d.car.year }, total: d.total, km: d.km };
}
