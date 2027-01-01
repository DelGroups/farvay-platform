import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { communityBlock, communityFollow, communityProfile, user } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { line, scrub } from './text';

export type Profile = typeof communityProfile.$inferSelect;

/**
 * Handles that cannot be taken: words the page uses for its own screens (the signed-in traveller's own story and profile
 * use the design's slot "anna"), and words that could pass for the team.
 */
const RESERVED = new Set(['anna', 'me', 'new', 'chista', 'admin', 'ride2room', 'farvay', 'support', 'help', 'team', 'staff', 'official', 'sample']);

/** "Anna Weber" -> "Anna W." Others never see a family name (design: "Your family name ... never on it"). */
export function shownName(full: string): string {
  // A name is words with letters: no numbers, emails or links (those would show to everyone).
  const parts = scrub(line(full, 80)).text.split(' ').filter((w) => w && /\p{L}/u.test(w) && !/[\d@/]|\[removed\]/.test(w));
  if (!parts.length) return '';
  const first = parts[0]!.slice(0, 30);
  const last = parts.length > 1 ? parts[parts.length - 1]! : '';
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first;
}

const ascii = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

async function freeHandle(db: Db, name: string): Promise<string> {
  const base = (ascii(name.split(' ')[0] ?? '') || 'traveller').slice(0, 16);
  for (let i = 0; i < 50; i++) {
    const h = i === 0 && !RESERVED.has(base) && base.length >= 3 ? base : `${base}${Math.floor(10 + Math.random() * (i < 10 ? 90 : 9990))}`;
    const [taken] = await db.select({ h: communityProfile.handle }).from(communityProfile).where(eq(communityProfile.handle, h));
    if (!taken) return h;
  }
  throw new ApiError(409, 'handle_busy', 'Try again in a moment.');
}

export async function profileOf(db: Db, userId: string): Promise<Profile | null> {
  const [p] = await db.select().from(communityProfile).where(eq(communityProfile.userId, userId));
  return p ?? null;
}

export const JoinInput = z
  .object({
    /** The name others see is made from this: first name and the first letter of the family name. */
    name: z.string().trim().min(1).max(80).optional(),
    home: z.string().trim().max(60).optional(),
    languages: z.string().trim().max(80).optional(),
    about: z.string().trim().max(300).optional(),
  })
  .strict();

/** Community needs a real, email-checked account: a guest who only paid by card has no profile. */
export async function requireMember(db: Db, u: { id: string; anonymous?: boolean }): Promise<Profile> {
  const p = await profileOf(db, u.id);
  if (p) return p;
  if (u.anonymous) throw new ApiError(403, 'email_sign_in_required', 'Sign in with your email to post, follow or write in Community.');
  return join(db, u.id, {});
}

/** The profile, made on first use from the account's name; changed later with PATCH /api/v1/community/me. */
export async function join(db: Db, userId: string, input: z.infer<typeof JoinInput>): Promise<Profile> {
  const have = await profileOf(db, userId);
  if (have) return have;
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u || u.deletedAt || u.isAnonymous) throw new ApiError(403, 'email_sign_in_required', 'Sign in with your email to use Community.');
  const name = shownName(input.name ?? (u.name && u.name !== 'Guest' && !u.name.includes('@') ? u.name : ''));
  if (!name) throw new ApiError(422, 'name_required', 'Tell us the name others should see: your first name is enough.', [{ field: 'name', message: 'Your first name' }]);
  const handle = await freeHandle(db, name);
  const [p] = await db
    .insert(communityProfile)
    .values({
      userId,
      handle,
      name,
      home: scrub(line(input.home ?? u.country ?? '', 60)).text,
      languages: scrub(line(input.languages ?? '', 80)).text,
      about: scrub(line(input.about ?? '', 300)).text,
      colour: 1 + (handle.charCodeAt(0) % 5),
    })
    .onConflictDoNothing()
    .returning();
  return p ?? (await profileOf(db, userId))!;
}

export async function updateMe(db: Db, userId: string, input: z.infer<typeof JoinInput>): Promise<Profile> {
  const p = await profileOf(db, userId);
  if (!p) return join(db, userId, input);
  const set: Partial<Profile> = { updatedAt: new Date() };
  if (input.name !== undefined) {
    const n = shownName(input.name);
    if (!n) throw new ApiError(422, 'name_required', 'Your first name is enough.');
    set.name = n;
  }
  if (input.home !== undefined) set.home = scrub(line(input.home, 60)).text;
  if (input.languages !== undefined) set.languages = scrub(line(input.languages, 80)).text;
  if (input.about !== undefined) set.about = scrub(line(input.about, 300)).text;
  const [out] = await db.update(communityProfile).set(set).where(eq(communityProfile.userId, userId)).returning();
  return out!;
}

export async function byHandle(db: Db, handle: string): Promise<Profile> {
  const h = handle.toLowerCase();
  if (!/^[a-z0-9]{2,24}$/.test(h)) throw notFound('person');
  const [p] = await db
    .select({ p: communityProfile })
    .from(communityProfile)
    .innerJoin(user, eq(user.id, communityProfile.userId))
    .where(and(eq(communityProfile.handle, h), sql`${user.deletedAt} is null`));
  if (!p) throw notFound('person');
  return p.p;
}

/** Everyone the viewer has blocked or who blocked the viewer: the two never see each other. */
export async function blockedBetween(db: Db, viewerId: string | null): Promise<Set<string>> {
  if (!viewerId) return new Set();
  const rows = await db
    .select()
    .from(communityBlock)
    .where(or(eq(communityBlock.blockerId, viewerId), eq(communityBlock.blockedId, viewerId)));
  return new Set(rows.map((r) => (r.blockerId === viewerId ? r.blockedId : r.blockerId)));
}

export async function iBlocked(db: Db, viewerId: string): Promise<string[]> {
  const rows = await db.select({ id: communityBlock.blockedId }).from(communityBlock).where(eq(communityBlock.blockerId, viewerId));
  return rows.map((r) => r.id);
}

export async function following(db: Db, viewerId: string | null): Promise<Set<string>> {
  if (!viewerId) return new Set();
  const rows = await db.select({ id: communityFollow.followeeId }).from(communityFollow).where(eq(communityFollow.followerId, viewerId));
  return new Set(rows.map((r) => r.id));
}

/** Followers and following counts for several people at once. */
export async function counts(db: Db, userIds: string[]) {
  const out = new Map<string, { followers: number; following: number }>();
  for (const id of userIds) out.set(id, { followers: 0, following: 0 });
  if (!userIds.length) return out;
  const fr = await db
    .select({ id: communityFollow.followeeId, n: sql<number>`count(*)::int` })
    .from(communityFollow)
    .where(inArray(communityFollow.followeeId, userIds))
    .groupBy(communityFollow.followeeId);
  const fg = await db
    .select({ id: communityFollow.followerId, n: sql<number>`count(*)::int` })
    .from(communityFollow)
    .where(inArray(communityFollow.followerId, userIds))
    .groupBy(communityFollow.followerId);
  for (const r of fr) out.get(r.id)!.followers = r.n;
  for (const r of fg) out.get(r.id)!.following = r.n;
  return out;
}

export async function follow(db: Db, me: Profile, handle: string, on: boolean) {
  const them = await byHandle(db, handle);
  if (them.userId === me.userId) throw new ApiError(422, 'own_profile', 'You cannot follow yourself.');
  if ((await blockedBetween(db, me.userId)).has(them.userId)) throw notFound('person');
  if (on) {
    const [{ n }] = (await db
      .select({ n: sql<number>`count(*)::int` })
      .from(communityFollow)
      .where(and(eq(communityFollow.followerId, me.userId), sql`${communityFollow.createdAt} > now() - interval '1 day'`))) as [{ n: number }];
    if (n >= 200) throw new ApiError(429, 'too_many_follows', 'You followed many people today. Try again tomorrow.');
    await db.insert(communityFollow).values({ followerId: me.userId, followeeId: them.userId }).onConflictDoNothing();
  } else {
    await db.delete(communityFollow).where(and(eq(communityFollow.followerId, me.userId), eq(communityFollow.followeeId, them.userId)));
  }
  return them;
}

export async function block(db: Db, me: Profile, handle: string, on: boolean) {
  const them = await byHandle(db, handle);
  if (them.userId === me.userId) throw new ApiError(422, 'own_profile', 'You cannot block yourself.');
  if (on) {
    await db.insert(communityBlock).values({ blockerId: me.userId, blockedId: them.userId }).onConflictDoNothing();
    // A block ends following both ways.
    await db
      .delete(communityFollow)
      .where(
        or(
          and(eq(communityFollow.followerId, me.userId), eq(communityFollow.followeeId, them.userId)),
          and(eq(communityFollow.followerId, them.userId), eq(communityFollow.followeeId, me.userId)),
        ),
      );
  } else {
    await db.delete(communityBlock).where(and(eq(communityBlock.blockerId, me.userId), eq(communityBlock.blockedId, them.userId)));
  }
  return them;
}

export function personView(p: Profile, c?: { followers: number; following: number }) {
  return {
    handle: p.handle,
    name: p.name,
    home: p.home,
    languages: p.languages,
    about: p.about,
    colour: p.colour,
    initials: initials(p.name),
    idChecked: Boolean(p.idCheckedAt),
    sample: p.sample,
    followers: c?.followers ?? 0,
    following: c?.following ?? 0,
    url: `/community#profile-${p.handle}`,
  };
}

export function initials(name: string): string {
  const w = name.replace(/\./g, '').split(' ').filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() || '?';
}
