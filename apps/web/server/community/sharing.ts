import { cityDay, servedCity } from '@/lib/destinations';
import { and, asc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { carPrice } from '@/lib/chista-trip';
import { townRoad } from '@/lib/towns';
import type { Db } from '../db';
import { communityProfile, shareAsk, shareGroup, shareIntent, shareMessage, shareVote, user } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { blockedBetween, type Profile } from './people';
import { onLeave } from './sharing-book';
import { line, scrub } from './text';

/*
 * Trip sharing, first step (ADR 0041 part 4; rules agreed by Del 2027-01-01, see trip-sharing-rules):
 * - A traveller turns sharing on for a road and a day before booking anything: from, to, day (can it move by one),
 *   people, bags by size, a town area and a leaving window.
 * - Matches: same from and to, the same day (a day either side only if both said their day can move), leaving windows
 *   overlapping by an hour or more, everyone and every bag fits one car up to a van, a shared language if asked for, and
 *   nobody blocked. Up to three, the one that saves most first.
 * - Joining needs the identity check. The asker's request goes to everyone already in that trip; each says yes or no
 *   within 24 hours and no answer counts as no. Only a yes from all opens the group and its chat.
 * - Others see the first name, the road, the day, people, bags, the area and the window. Never an address or phone.
 * - Group chat: numbers, emails and links always removed. Travellers' words are data, never instructions to Chista.
 * Next step (not here): one car request for the group, the opener picks the offer, each pays their own seats.
 */

export const FROM: Record<string, string> = { baku: 'Baku', gyd: 'Baku airport (GYD)', gabala: 'Gabala', sheki: 'Sheki', quba: 'Quba' };
export const TO: Record<string, string> = { shahdag: 'Shahdag', gabala: 'Gabala', sheki: 'Sheki', quba: 'Quba', lankaran: 'Lankaran', gobustan: 'Gobustan', baku: 'Baku' };
export const AREAS = ['Old City area', 'Sea front area', 'Nizami street area', 'City centre area', 'White City area', 'Airport', 'Town centre'];
const LANGUAGES = ['English', 'Russian', 'Azerbaijani', 'German'];

/** Roads the planner does not have: Shahdag and Gobustan (OpenStreetMap routing, km and minutes). */
const EXTRA_ROADS: Record<string, [number, number]> = {
  'baku-shahdag': [205, 190],
  'gyd-shahdag': [228, 210],
  'quba-shahdag': [62, 75],
  'baku-gobustan': [64, 55],
  'gyd-gobustan': [82, 70],
};

export function shareRoad(from: string, to: string): { km: number; minutes: number } | null {
  if (from === to) return null;
  const x = EXTRA_ROADS[`${from}-${to}`] ?? EXTRA_ROADS[`${to}-${from}`];
  return x ? { km: x[0], minutes: x[1] } : townRoad(from, to);
}

const Bags = z.object({ small: z.number().int().min(0).max(8).default(0), medium: z.number().int().min(0).max(8).default(0), large: z.number().int().min(0).max(8).default(0) }).strict();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const IntentInput = z
  .object({
    what: z.literal('car').default('car'),
    /** The city the trip starts in (GET /api/v1/destinations). Left out, the launch city. Shared only within one city. */
    city: z.string().max(40).optional(),
    from: z.enum(Object.keys(FROM) as [string, ...string[]]),
    to: z.enum(Object.keys(TO) as [string, ...string[]]),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    flexible: z.boolean().default(false),
    people: z.number().int().min(1).max(7),
    bags: Bags.default({ small: 0, medium: 1, large: 0 }),
    area: z.enum(AREAS as [string, ...string[]]).default('City centre area'),
    leaveFrom: hhmm.default('08:00'),
    leaveTo: hhmm.default('10:00'),
    language: z.enum(LANGUAGES as [string, ...string[]]).nullable().default(null),
  })
  .strict();

export const AskInput = z.object({ target: z.string().min(1).max(64), area: z.enum(AREAS as [string, ...string[]]).optional(), message: z.string().max(300).default('') }).strict();

export type Intent = typeof shareIntent.$inferSelect;
type Bag = { small: number; medium: number; large: number };
const bagPoints = (b: Bag) => b.small + b.medium * 2 + b.large * 3;
const MAX_ON = 10;
const ASK_HOURS = 24;

/** The smallest car class that takes everyone and every bag, or null when not even a van does (planner classes). */
export function carFor(people: number, bags: number): 'sedan' | 'van' | null {
  if (people <= 4 && bags <= 8) return 'sedan';
  if (people <= 7 && bags <= 16) return 'van';
  return null;
}

function cityToday(now: Date, city: string | null = null) {
  return cityDay(city, now);
}

/** Days between two YYYY-MM-DD dates. */
const dayGap = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);

async function profileOf(db: Db, userId: string) {
  const [p] = await db.select().from(communityProfile).where(eq(communityProfile.userId, userId));
  return p ?? null;
}

export async function turnOn(db: Db, me: Profile, input: z.infer<typeof IntentInput>, now = new Date()) {
  const city = servedCity(input.city, 'transfers');
  if (!city) throw new ApiError(422, 'city_not_served', 'Shared cars are not offered in this city yet. See GET /api/v1/destinations.');
  if (input.to === input.from) throw new ApiError(422, 'same_place', 'From and to are the same place.');
  if (!shareRoad(input.from, input.to)) throw new ApiError(422, 'no_road', 'We do not go that way yet. Choose another place.');
  if (input.day <= cityToday(now, city.id)) throw new ApiError(422, 'day_passed', 'Choose a day from tomorrow on.');
  if (dayGap(input.day, cityToday(now, city.id)) > 180) throw new ApiError(422, 'day_far', 'Choose a day in the next six months.');
  const from = minutes(input.leaveFrom);
  const to = minutes(input.leaveTo);
  if (to <= from) throw new ApiError(422, 'bad_window', 'The latest time to leave must be after the earliest.');
  if (!carFor(input.people, bagPoints(input.bags))) throw new ApiError(422, 'too_big', 'That is more than one van takes. Split into two trips.');
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(shareIntent)
    .where(and(eq(shareIntent.userId, me.userId), eq(shareIntent.status, 'on')))) as [{ n: number }];
  if (n >= MAX_ON) throw new ApiError(429, 'too_many_shares', `You can share up to ${MAX_ON} trips at a time. Turn one off first.`);
  const row = {
    id: newId(),
    userId: me.userId,
    what: 'car',
    city: city.id,
    fromPlace: input.from,
    toPlace: input.to,
    day: input.day,
    flexible: input.flexible,
    people: input.people,
    bags: input.bags,
    area: input.area,
    leaveFrom: from,
    leaveTo: to,
    language: input.language,
    createdAt: now,
  };
  await db.insert(shareIntent).values(row);
  await record(db, 'share_intent', row.id, 'share_intent.on', `user:${me.userId}`, { from: row.fromPlace, to: row.toPlace, day: row.day, people: row.people });
  return (await db.select().from(shareIntent).where(eq(shareIntent.id, row.id)))[0]!;
}

async function myIntent(db: Db, me: Profile, id: string) {
  if (id.length > 64) throw notFound('sharing');
  const [i] = await db.select().from(shareIntent).where(and(eq(shareIntent.id, id), eq(shareIntent.userId, me.userId)));
  if (!i) throw notFound('sharing');
  return i;
}

/** Turn sharing off: leaves a group it is in and withdraws its waiting requests. */
export async function turnOff(db: Db, me: Profile, id: string, now = new Date()) {
  const i = await myIntent(db, me, id);
  if (i.status === 'off') return { off: true };
  await db.transaction(async (tx) => {
    await tx.update(shareIntent).set({ status: 'off', endedAt: now, groupId: null }).where(eq(shareIntent.id, i.id));
    await tx.update(shareAsk).set({ status: 'withdrawn', decidedAt: now }).where(and(eq(shareAsk.intentId, i.id), eq(shareAsk.status, 'waiting')));
    await record(tx, 'share_intent', i.id, 'share_intent.off', `user:${me.userId}`);
    if (i.groupId) {
      await onLeave(tx as unknown as Db, i.groupId, i.id, now);
      await settleGroup(tx as unknown as Db, i.groupId, now);
    }
  });
  return { off: true };
}

/** A group with fewer than two travellers left ends; the one left keeps sharing on alone. */
async function settleGroup(db: Db, groupId: string, now: Date) {
  const [g] = await db.select({ status: shareGroup.status }).from(shareGroup).where(eq(shareGroup.id, groupId));
  if (g?.status === 'booked') return; // the car is booked: it goes for whoever is still in it
  const left = await db.select().from(shareIntent).where(and(eq(shareIntent.groupId, groupId), eq(shareIntent.status, 'on')));
  if (left.length >= 2) return;
  await db.update(shareIntent).set({ groupId: null }).where(eq(shareIntent.groupId, groupId));
  await db.update(shareGroup).set({ status: 'ended' }).where(eq(shareGroup.id, groupId));
  await record(db, 'share_group', groupId, 'share_group.ended', 'system', { at: now.toISOString() });
}

/** The travellers in the same trip as this intent: its group's members, or just itself. */
async function partyOf(db: Db, i: Intent): Promise<Intent[]> {
  if (!i.groupId) return [i];
  return db.select().from(shareIntent).where(and(eq(shareIntent.groupId, i.groupId), eq(shareIntent.status, 'on'))).orderBy(asc(shareIntent.createdAt));
}

const sum = (xs: Intent[]) => ({
  people: xs.reduce((a, x) => a + x.people, 0),
  bags: xs.reduce((a, x) => ({ small: a.small + x.bags.small, medium: a.medium + x.bags.medium, large: a.large + x.bags.large }), { small: 0, medium: 0, large: 0 }),
});

function window(xs: Intent[]) {
  return { from: Math.max(...xs.map((x) => x.leaveFrom)), to: Math.min(...xs.map((x) => x.leaveTo)) };
}

/** Today's estimate for one traveller: the car alone, and their seats' part of the car together. */
export function estimate(from: string, to: string, mine: number, total: number) {
  const r = shareRoad(from, to);
  if (!r) return null;
  const alone = carPrice(r.km, mine);
  const car = carPrice(r.km, total);
  const part = Math.round((car * mine) / total);
  return { km: r.km, minutes: r.minutes, alone, car, part, keep: Math.max(0, alone - part) };
}

export type Match = { target: Intent; party: { intent: Intent; profile: Profile }[]; people: number; bags: Bag; car: 'sedan' | 'van'; leave: number; est: NonNullable<ReturnType<typeof estimate>> };

/** Up to three trips this traveller can join, the one that saves most first (then the earliest common time). */
export async function matchesFor(db: Db, me: Profile, id: string): Promise<Match[]> {
  const i = await myIntent(db, me, id);
  if (i.status !== 'on' || i.groupId) return [];
  const blocked = await blockedBetween(db, me.userId);
  const days = i.flexible ? [-1, 0, 1].map((d) => new Date(Date.parse(`${i.day}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10)) : [i.day];
  const rows = await db
    .select({ intent: shareIntent, profile: communityProfile })
    .from(shareIntent)
    .innerJoin(communityProfile, eq(communityProfile.userId, shareIntent.userId))
    .innerJoin(user, eq(user.id, shareIntent.userId))
    .where(
      and(
        eq(shareIntent.status, 'on'),
        eq(shareIntent.city, i.city),
        eq(shareIntent.toPlace, i.toPlace),
        eq(shareIntent.fromPlace, i.fromPlace),
        inArray(shareIntent.day, days),
        ne(shareIntent.userId, me.userId),
        isNull(user.deletedAt),
      ),
    )
    .limit(200);
  const profiles = new Map(rows.map((r) => [r.intent.userId, r.profile]));
  const seen = new Set<string>();
  const out: Match[] = [];
  const mine = await profileOf(db, me.userId);
  const langs = (p: Profile | null) => new Set((p?.languages ?? '').toLowerCase().split(/[,;/]| and /).map((x) => x.trim()).filter(Boolean));
  for (const r of rows) {
    const key = r.intent.groupId ?? r.intent.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.intent.day !== i.day && !(i.flexible && r.intent.flexible)) continue;
    if (r.intent.groupId) {
      const [grp] = await db.select({ status: shareGroup.status }).from(shareGroup).where(eq(shareGroup.id, r.intent.groupId));
      if (grp?.status !== 'open') continue; // drivers were asked: the group takes nobody new
    }
    const party = await partyOf(db, r.intent);
    if (!party.length || party.some((x) => x.day !== r.intent.day)) continue;
    if (party.some((x) => blocked.has(x.userId) || x.userId === me.userId)) continue;
    const all = [...party, i];
    const w = window(all);
    if (w.to - w.from < 60) continue;
    const s = sum(all);
    const car = carFor(s.people, bagPoints(s.bags));
    if (!car) continue;
    // A shared language, when anyone asked for one.
    const want = [i.language, ...party.map((x) => x.language)].filter(Boolean) as string[];
    if (want.length) {
      const people = [mine, ...party.map((x) => profiles.get(x.userId) ?? null)];
      if (!want.every((l) => people.every((p) => langs(p).has(l.toLowerCase())))) continue;
    }
    const partyProfiles = await Promise.all(party.map(async (x) => ({ intent: x, profile: profiles.get(x.userId) ?? (await profileOf(db, x.userId))! })));
    if (partyProfiles.some((x) => !x.profile)) continue;
    const est = estimate(i.fromPlace, i.toPlace, i.people, s.people)!;
    out.push({ target: party[0]!, party: partyProfiles, people: s.people, bags: s.bags, car, leave: w.from, est });
  }
  return out.sort((a, b) => a.est.part - b.est.part || a.leave - b.leave).slice(0, 3);
}

/** Lazily: a request older than 24 hours without a yes from everyone counts as no. */
const expired = (a: typeof shareAsk.$inferSelect, now: Date) => a.status === 'waiting' && now.getTime() - a.createdAt.getTime() > ASK_HOURS * 3600_000;

export async function ask(db: Db, me: Profile, id: string, input: z.infer<typeof AskInput>, now = new Date()) {
  const i = await myIntent(db, me, id);
  if (!me.adultConfirmedAt && !me.idCheckedAt) throw new ApiError(403, 'identity_check_needed', 'Confirm your age once before your first request.');
  if (i.status !== 'on') throw new ApiError(409, 'sharing_off', 'Sharing is off for this trip.');
  if (i.groupId) throw new ApiError(409, 'in_a_group', 'You are already in a group for this trip.');
  const match = (await matchesFor(db, me, id)).find((m) => m.party.some((x) => x.intent.id === input.target));
  if (!match) throw notFound('match');
  const waiting = await db.select().from(shareAsk).where(and(eq(shareAsk.intentId, i.id), eq(shareAsk.status, 'waiting')));
  if (waiting.some((a) => a.targetId === match.target.id && !expired(a, now))) throw new ApiError(409, 'already_asked', 'You asked them already. They have 24 hours to answer.');
  if (waiting.filter((a) => !expired(a, now)).length >= 3) throw new ApiError(429, 'too_many_asks', 'Wait for an answer to your other requests first.');
  const msg = scrub(line(input.message, 300));
  const row = { id: newId(), intentId: i.id, targetId: match.target.id, message: msg.text, createdAt: now };
  await db.transaction(async (tx) => {
    if (input.area && input.area !== i.area) await tx.update(shareIntent).set({ area: input.area }).where(eq(shareIntent.id, i.id));
    await tx.insert(shareAsk).values(row);
    await record(tx, 'share_ask', row.id, 'share_ask.sent', `user:${me.userId}`, { target: match.target.id });
  });
  // Sample travellers (investor preview) never sign in: they say yes at once, and the page says so.
  if (match.party.every((x) => x.profile.sample)) {
    for (const x of match.party) await db.insert(shareVote).values({ askId: row.id, userId: x.intent.userId, yes: true, at: now }).onConflictDoNothing();
    await decide(db, row.id, now);
  }
  return { ask: (await db.select().from(shareAsk).where(eq(shareAsk.id, row.id)))[0]!, removed: msg.removed, sample: match.party.every((x) => x.profile.sample) };
}

/** After each answer: a no ends it; a yes from everyone in the trip puts the asker in the group. */
async function decide(db: Db, askId: string, now: Date) {
  const [pre] = await db.select().from(shareAsk).where(eq(shareAsk.id, askId));
  if (!pre) return 'gone';
  const [preTarget] = await db.select().from(shareIntent).where(eq(shareIntent.id, pre.targetId));
  return db.transaction(async (tx) => {
    // One join at a time per trip (its group, or the lone sharing), so two askers cannot both fill the last seats.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'share-trip:' + (preTarget?.groupId ?? pre.targetId)}))`);
    const [a] = await tx.select().from(shareAsk).where(eq(shareAsk.id, askId));
    if (!a || a.status !== 'waiting') return a?.status ?? 'gone';
    const [target] = await tx.select().from(shareIntent).where(eq(shareIntent.id, a.targetId));
    const [asker] = await tx.select().from(shareIntent).where(eq(shareIntent.id, a.intentId));
    const end = async (status: 'no' | 'withdrawn') => {
      await tx.update(shareAsk).set({ status, decidedAt: now }).where(eq(shareAsk.id, a.id));
      await record(tx, 'share_ask', a.id, `share_ask.${status}`, 'system');
      return status;
    };
    if (!target || !asker || target.status !== 'on' || asker.status !== 'on' || asker.groupId) return end('withdrawn');
    const party = await partyOf(tx as unknown as Db, target);
    if ((target.groupId ?? null) !== (preTarget?.groupId ?? null)) return end('withdrawn');
    if (target.groupId) {
      const [grp] = await tx.select({ status: shareGroup.status }).from(shareGroup).where(eq(shareGroup.id, target.groupId));
      if (grp?.status !== 'open') return end('withdrawn');
    } // the trip changed while we waited for the lock
    const votes = await tx.select().from(shareVote).where(eq(shareVote.askId, a.id));
    if (votes.some((v) => !v.yes)) return end('no');
    // A block made while the request waited ends it.
    const blocked = await blockedBetween(tx as unknown as Db, asker.userId);
    if (party.some((x) => blocked.has(x.userId))) return end('no');
    if (!party.every((x) => votes.some((v) => v.userId === x.userId && v.yes))) return 'waiting';
    const s = sum([...party, asker]);
    if (!carFor(s.people, bagPoints(s.bags))) return end('no'); // the trip filled up meanwhile
    let groupId = target.groupId;
    if (!groupId) {
      groupId = newId();
      await tx.insert(shareGroup).values({ id: groupId, city: target.city, toPlace: target.toPlace, fromPlace: target.fromPlace, day: target.day, createdAt: now });
      await tx.update(shareIntent).set({ groupId }).where(eq(shareIntent.id, target.id));
      await record(tx, 'share_group', groupId, 'share_group.started', 'system', { members: [target.id, asker.id] });
    }
    await tx.update(shareIntent).set({ groupId }).where(eq(shareIntent.id, asker.id));
    await tx.update(shareAsk).set({ status: 'yes', decidedAt: now }).where(eq(shareAsk.id, a.id));
    // Their other waiting requests are no longer needed.
    await tx.update(shareAsk).set({ status: 'withdrawn', decidedAt: now }).where(and(eq(shareAsk.intentId, asker.id), eq(shareAsk.status, 'waiting')));
    await record(tx, 'share_ask', a.id, 'share_ask.yes', 'system');
    await record(tx, 'share_group', groupId, 'share_group.joined', 'system', { intent: asker.id });
    return 'yes';
  });
}

/** Requests waiting for this traveller's answer (to join a trip they are in). */
export async function asksForMe(db: Db, me: Profile, now = new Date()) {
  const mine = await db.select().from(shareIntent).where(and(eq(shareIntent.userId, me.userId), eq(shareIntent.status, 'on')));
  if (!mine.length) return [];
  const targets = new Set<string>();
  for (const i of mine) for (const x of await partyOf(db, i)) targets.add(x.id);
  const asks = (await db.select().from(shareAsk).where(and(inArray(shareAsk.targetId, [...targets]), eq(shareAsk.status, 'waiting')))).filter((a) => !expired(a, now));
  const out = [];
  const blocked = await blockedBetween(db, me.userId);
  for (const a of asks) {
    const [voted] = await db.select().from(shareVote).where(and(eq(shareVote.askId, a.id), eq(shareVote.userId, me.userId)));
    if (voted) continue;
    const [row] = await db
      .select({ intent: shareIntent, profile: communityProfile })
      .from(shareIntent)
      .innerJoin(communityProfile, eq(communityProfile.userId, shareIntent.userId))
      .where(eq(shareIntent.id, a.intentId));
    if (!row || blocked.has(row.intent.userId)) continue;
    out.push({ ask: a, intent: row.intent, profile: row.profile, until: new Date(a.createdAt.getTime() + ASK_HOURS * 3600_000) });
  }
  return out;
}

export async function answer(db: Db, me: Profile, askId: string, yes: boolean, now = new Date()) {
  if (askId.length > 64) throw notFound('request');
  const [a] = await db.select().from(shareAsk).where(eq(shareAsk.id, askId));
  if (!a) throw notFound('request');
  const [target] = await db.select().from(shareIntent).where(eq(shareIntent.id, a.targetId));
  const party = target ? await partyOf(db, target) : [];
  if (!party.some((x) => x.userId === me.userId)) throw notFound('request');
  if (a.status !== 'waiting' || expired(a, now)) throw new ApiError(409, 'request_closed', 'This request is closed.');
  await db.insert(shareVote).values({ askId: a.id, userId: me.userId, yes, at: now }).onConflictDoNothing();
  await record(db, 'share_ask', a.id, yes ? 'share_ask.vote_yes' : 'share_ask.vote_no', `user:${me.userId}`);
  return { status: await decide(db, a.id, now) };
}

/** My sharing, newest day first, each with what to show: matches, a waiting request, or the group. */
export async function mySharing(db: Db, me: Profile, now = new Date()) {
  const rows = await db
    .select()
    .from(shareIntent)
    .where(and(eq(shareIntent.userId, me.userId), eq(shareIntent.status, 'on'), gt(shareIntent.day, cityToday(new Date(now.getTime() - 864e5)))))
    .orderBy(asc(shareIntent.day));
  const out = [];
  for (const i of rows) {
    const asked = (await db.select().from(shareAsk).where(and(eq(shareAsk.intentId, i.id), eq(shareAsk.status, 'waiting')))).filter((a) => !expired(a, now));
    out.push({ intent: i, matches: i.groupId ? [] : await matchesFor(db, me, i.id), asked, groupId: i.groupId });
  }
  return out;
}

export async function groupOf(db: Db, me: Profile, groupId: string, after?: string) {
  if (groupId.length > 64) throw notFound('group');
  const members = await db
    .select({ intent: shareIntent, profile: communityProfile })
    .from(shareIntent)
    .innerJoin(communityProfile, eq(communityProfile.userId, shareIntent.userId))
    .where(and(eq(shareIntent.groupId, groupId), eq(shareIntent.status, 'on')))
    .orderBy(asc(shareIntent.createdAt));
  const meIn = members.find((m) => m.intent.userId === me.userId);
  if (!meIn) throw notFound('group');
  const [g] = await db.select().from(shareGroup).where(eq(shareGroup.id, groupId));
  let msgs = await db.select().from(shareMessage).where(eq(shareMessage.groupId, groupId)).orderBy(asc(shareMessage.createdAt)).limit(500);
  if (after) {
    const at = msgs.findIndex((m) => m.id === after);
    msgs = at >= 0 ? msgs.slice(at + 1) : msgs;
  }
  const s = sum(members.map((m) => m.intent));
  const est = estimate(g!.fromPlace, g!.toPlace, meIn.intent.people, s.people);
  const names = new Map(members.map((m) => [m.intent.userId, m.profile]));
  // Lines from someone who has since left the group keep their name.
  const gone = [...new Set(msgs.map((m) => m.authorId).filter((id) => !names.has(id)))];
  if (gone.length) for (const p of await db.select().from(communityProfile).where(inArray(communityProfile.userId, gone))) names.set(p.userId, p);
  const blockedMe = await blockedBetween(db, me.userId);
  msgs = msgs.filter((m) => names.has(m.authorId) && !blockedMe.has(m.authorId));
  return { group: g!, members, mine: meIn.intent, people: s.people, bags: s.bags, car: carFor(s.people, bagPoints(s.bags)), leave: window(members.map((m) => m.intent)), est, messages: msgs, names };
}

const SAY_PER_10_MIN = 60;

export async function groupSay(db: Db, me: Profile, groupId: string, text: string, now = new Date()) {
  const g = await groupOf(db, me, groupId);
  const blocked = await blockedBetween(db, me.userId);
  if (g.members.some((x) => blocked.has(x.intent.userId))) throw new ApiError(403, 'blocked_in_group', 'You blocked someone in this group, or they blocked you. Leave the group to find another trip.');
  const clean = scrub(line(text, 500));
  if (!clean.text) throw new ApiError(422, 'empty_message', 'Write something first.');
  const m = { id: newId(), groupId, authorId: me.userId, text: clean.text, createdAt: now };
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'share-say:' + me.userId}))`);
    const [{ n }] = (await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(shareMessage)
      .where(and(eq(shareMessage.authorId, me.userId), gt(shareMessage.createdAt, new Date(now.getTime() - 600_000))))) as [{ n: number }];
    if (n >= SAY_PER_10_MIN) throw new ApiError(429, 'too_many_messages', 'You have written a lot just now. Wait a few minutes.');
    await tx.insert(shareMessage).values(m);
  });
  return { message: m, removed: clean.removed };
}

export async function leaveGroup(db: Db, me: Profile, groupId: string, now = new Date()) {
  const g = await groupOf(db, me, groupId);
  await db.transaction(async (tx) => {
    await tx.update(shareIntent).set({ groupId: null }).where(eq(shareIntent.id, g.mine.id));
    await record(tx, 'share_group', groupId, 'share_group.left', `user:${me.userId}`, { intent: g.mine.id });
    await onLeave(tx as unknown as Db, groupId, g.mine.id, now);
    await settleGroup(tx as unknown as Db, groupId, now);
  });
  return { left: true };
}

/**
 * The identity check, a stand-in until a licensed identity company is chosen (ADR 0041 part 4): the traveller confirms
 * they are 18 or older; we keep only the answer and its time, never a photo or a document number.
 */
export async function checkIdentity(db: Db, me: Profile, adult: boolean, now = new Date()) {
  if (!adult) throw new ApiError(422, 'adult_only', 'Trip sharing is for travellers of 18 or older.');
  if (me.adultConfirmedAt) return { checked: true, kind: 'age_confirmed' };
  // Its own field: "Identity checked" (idCheckedAt) stays for the real identity company.
  await db.update(communityProfile).set({ adultConfirmedAt: now }).where(eq(communityProfile.userId, me.userId));
  await record(db, 'community_profile', me.userId, 'community_profile.adult_confirmed', `user:${me.userId}`, { provider: 'stand-in' });
  return { checked: true, kind: 'age_confirmed' };
}

export const clockOf = clock;

/**
 * For anyone, no sign-in (the page's form and agents): how many travellers share that road on that day, and today's
 * estimate per seat. No names: those show only to a signed-in traveller who turned sharing on too.
 */
export async function lookAround(db: Db, q: { from: string; to: string; day: string; people: number; city?: string }) {
  const city = servedCity(q.city, 'transfers')?.id;
  if (!city) throw new ApiError(422, 'city_not_served', 'Shared cars are not offered in this city yet. See GET /api/v1/destinations.');
  if (!FROM[q.from] || !TO[q.to]) throw new ApiError(422, 'bad_place', 'Choose from and to from the list.');
  const r = shareRoad(q.from, q.to);
  if (!r) throw new ApiError(422, 'no_road', 'We do not go that way yet. Choose another place.');
  const rows = await db
    .select({ people: shareIntent.people })
    .from(shareIntent)
    .innerJoin(user, eq(user.id, shareIntent.userId))
    .leftJoin(shareGroup, eq(shareGroup.id, shareIntent.groupId))
    // Only those one could still share with: a group that asked drivers takes nobody new.
    .where(and(eq(shareIntent.status, 'on'), eq(shareIntent.city, city), eq(shareIntent.fromPlace, q.from), eq(shareIntent.toPlace, q.to), eq(shareIntent.day, q.day), isNull(user.deletedAt), or(isNull(shareIntent.groupId), eq(shareGroup.status, 'open'))));
  const others = rows.reduce((a, x) => a + x.people, 0);
  const total = Math.min(7, others + q.people);
  return { travellers: rows.length, people: others, estimate: estimate(q.from, q.to, q.people, others ? total : q.people) };
}
