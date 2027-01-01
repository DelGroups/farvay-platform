import { and, asc, desc, eq, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { communityComment, communityLike, communityPhoto, communityPost, communityProfile, communityReport, communitySave, communityFollow, communityBlock, booking, transferRequest, trip, user } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { fileStore } from '../storage';
import { TOWNS } from '@/lib/towns';
import { DEFAULT_CITY, findCity, liveCities } from '@/lib/destinations';
import { blockedBetween, following, type Profile } from './people';
import { line, lines, scrub } from './text';

export type Post = typeof communityPost.$inferSelect;
export type Photo = typeof communityPhoto.$inferSelect;
export const STORY_HOURS = 24;
const POSTS_PER_DAY = 20;
const COMMENTS_PER_DAY = 200;
/** Three different travellers report the same thing: it is hidden at once, until a person in the team decides. */
export const HIDE_AT_REPORTS = 3;
/** How old a reporter's account must be to count towards hiding. */
export const HIDE_ACCOUNT_DAYS = 3;

export type Attach =
  | { kind: 'plan'; title: string; route: string; people: number; days: number; perPerson?: number; story?: string }
  | { kind: 'chista'; dest: string }
  | { kind: 'share'; to: string }
  | { kind: 'ticket'; name: string; from: number };

/** Places a post may name: the planner's towns and the best-known sights (design: "the town or the sight, never the exact spot"). */
export const PLACES = [
  'Baku',
  'Old City, Baku',
  'Heydar Aliyev Center, Baku',
  'Gobustan',
  ...Object.values(TOWNS).map((t) => t.name).filter((n) => n !== 'Baku'),
  'Shahdag',
  'Khinalig, Quba',
  'No place',
];

export const PostInput = z
  .object({
    kind: z.enum(['post', 'story']).default('post'),
    /** The city the post belongs to (GET /api/v1/destinations). Left out, the launch city. */
    city: z.string().max(40).optional(),
    caption: z.string().max(600).default(''),
    place: z.enum(PLACES as [string, ...string[]]).default('No place'),
    audience: z.enum(['everyone', 'followers', 'me']).default('everyone'),
    /** Keep it back until you say you have left the place (design default: on). */
    showAfterLeaving: z.boolean().default(false),
    /** One of your own trip plans (GET /api/v1/trips): it is attached without your dates, prices paid or room. */
    tripId: z.string().max(64).optional(),
  })
  .strict();

type Viewer = { id: string } | null;

/** Is this post shown to this viewer right now? The same rule for the page, the API and photos. */
export function visibleTo(p: Post, viewer: Viewer, ctx: { follows: Set<string>; blocked: Set<string> }, now = new Date()): boolean {
  if (p.deletedAt) return false;
  const own = viewer?.id === p.authorId;
  if (own) return true;
  if (p.hiddenAt || !p.shownAt || p.shownAt > now) return false;
  if (ctx.blocked.has(p.authorId)) return false;
  if (p.kind === 'story' && p.shownAt.getTime() < now.getTime() - STORY_HOURS * 3600_000) return false;
  if (p.audience === 'everyone') return true;
  if (p.audience === 'followers') return ctx.follows.has(p.authorId);
  return false;
}

/** SQL for the same rule (lists). Own posts are added separately by the callers that show them. */
function seenBy(viewer: Viewer, now: Date): SQL {
  // A story shows for 24 hours from when it first showed: the rule lives here so no list can miss it.
  // Dates go into raw SQL as ISO text: the Postgres driver on the live site cannot send a Date object here (PGlite can).
  const fresh = sql`(${communityPost.kind} <> 'story' or ${communityPost.shownAt} > ${new Date(now.getTime() - STORY_HOURS * 3600_000).toISOString()})`;
  const base = and(isNull(communityPost.deletedAt), isNull(communityPost.hiddenAt), lte(communityPost.shownAt, now), fresh)!;
  const aud = viewer
    ? or(
        eq(communityPost.audience, 'everyone'),
        and(
          eq(communityPost.audience, 'followers'),
          sql`exists (select 1 from ${communityFollow} f where f.follower_id = ${viewer.id} and f.followee_id = ${communityPost.authorId})`,
        ),
      )!
    : eq(communityPost.audience, 'everyone');
  const notBlocked = viewer
    ? sql`not exists (select 1 from community_block b where (b.blocker_id = ${viewer.id} and b.blocked_id = ${communityPost.authorId}) or (b.blocked_id = ${viewer.id} and b.blocker_id = ${communityPost.authorId}))`
    : sql`true`;
  const mine = viewer ? and(eq(communityPost.authorId, viewer.id), isNull(communityPost.deletedAt))! : sql`false`;
  return or(and(base, aud, notBlocked), mine)!;
}

export type Card = {
  post: Post;
  author: Profile;
  photos: Photo[];
  likes: number;
  comments: number;
  likedByMe: boolean;
  savedByMe: boolean;
};

async function cards(db: Db, rows: { post: Post; author: Profile }[], viewer: Viewer): Promise<Card[]> {
  const ids = rows.map((r) => r.post.id);
  if (!ids.length) return [];
  const photos = await db.select().from(communityPhoto).where(inArray(communityPhoto.postId, ids)).orderBy(asc(communityPhoto.position));
  const likes = await db
    .select({ id: communityLike.postId, n: sql<number>`count(*)::int` })
    .from(communityLike)
    .where(inArray(communityLike.postId, ids))
    .groupBy(communityLike.postId);
  const cms = await db
    .select({ id: communityComment.postId, n: sql<number>`count(*)::int` })
    .from(communityComment)
    .where(and(inArray(communityComment.postId, ids), isNull(communityComment.deletedAt), isNull(communityComment.hiddenAt)))
    .groupBy(communityComment.postId);
  const mine = viewer ? await db.select({ id: communityLike.postId }).from(communityLike).where(and(inArray(communityLike.postId, ids), eq(communityLike.userId, viewer.id))) : [];
  const saved = viewer ? await db.select({ id: communitySave.postId }).from(communitySave).where(and(inArray(communitySave.postId, ids), eq(communitySave.userId, viewer.id))) : [];
  const L = new Map(likes.map((r) => [r.id, r.n]));
  const C = new Map(cms.map((r) => [r.id, r.n]));
  const ML = new Set(mine.map((r) => r.id));
  const MS = new Set(saved.map((r) => r.id));
  return rows.map((r) => ({
    ...r,
    photos: photos.filter((p) => p.postId === r.post.id),
    likes: L.get(r.post.id) ?? 0,
    comments: C.get(r.post.id) ?? 0,
    likedByMe: ML.has(r.post.id),
    savedByMe: MS.has(r.post.id),
  }));
}

const live = () => sql`${user.deletedAt} is null`;

/** Newest first, with a cursor (the createdAt and id of the last item seen). */
export async function listPosts(
  db: Db,
  viewer: Viewer,
  o: { kind?: 'post' | 'story'; authorId?: string; place?: string; cursor?: string | null; limit?: number; followingOnly?: boolean } = {},
  now = new Date(),
) {
  const limit = Math.min(o.limit ?? 20, 50);
  const where: SQL[] = [seenBy(viewer, now), live()];
  if (o.kind) where.push(eq(communityPost.kind, o.kind));
  if (o.authorId) where.push(eq(communityPost.authorId, o.authorId));
  if (o.place) where.push(sql`${communityPost.place} ilike ${'%' + o.place.replace(/[%_\\]/g, '') + '%'}`);
  if (o.followingOnly && viewer)
    where.push(sql`(${communityPost.authorId} = ${viewer.id} or exists (select 1 from ${communityFollow} f where f.follower_id = ${viewer.id} and f.followee_id = ${communityPost.authorId}))`);
  const cur = decodeCursor(o.cursor);
  if (cur) where.push(or(lt(communityPost.createdAt, cur.at), and(eq(communityPost.createdAt, cur.at), lt(communityPost.id, cur.id)))!);
  const rows = await db
    .select({ post: communityPost, author: communityProfile })
    .from(communityPost)
    .innerJoin(communityProfile, eq(communityProfile.userId, communityPost.authorId))
    .innerJoin(user, eq(user.id, communityPost.authorId))
    .where(and(...where))
    .orderBy(desc(communityPost.createdAt), desc(communityPost.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = rows.length > limit ? rows[limit - 1] : null;
  return { items: await cards(db, page, viewer), nextCursor: last ? encodeCursor(last.post.createdAt, last.post.id) : null };
}

export function encodeCursor(at: Date, id: string) {
  return Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
}
function decodeCursor(c?: string | null): { at: Date; id: string } | null {
  if (!c) return null;
  try {
    const [at, id] = Buffer.from(c, 'base64url').toString().split('|');
    const d = new Date(at!);
    if (!id || Number.isNaN(d.getTime())) return null;
    return { at: d, id };
  } catch {
    return null;
  }
}

export async function getPost(db: Db, viewer: Viewer, id: string, now = new Date()): Promise<Card> {
  if (id.length > 64) throw notFound('post');
  const [r] = await db
    .select({ post: communityPost, author: communityProfile })
    .from(communityPost)
    .innerJoin(communityProfile, eq(communityProfile.userId, communityPost.authorId))
    .innerJoin(user, eq(user.id, communityPost.authorId))
    .where(and(eq(communityPost.id, id), live()));
  if (!r) throw notFound('post');
  const ctx = { follows: await following(db, viewer?.id ?? null), blocked: await blockedBetween(db, viewer?.id ?? null) };
  if (!visibleTo(r.post, viewer, ctx, now)) throw notFound('post');
  return (await cards(db, [r], viewer))[0]!;
}

export async function commentsOf(db: Db, viewer: Viewer, postId: string) {
  await getPost(db, viewer, postId);
  const blocked = await blockedBetween(db, viewer?.id ?? null);
  const rows = await db
    .select({ c: communityComment, a: communityProfile })
    .from(communityComment)
    .innerJoin(communityProfile, eq(communityProfile.userId, communityComment.authorId))
    .innerJoin(user, eq(user.id, communityComment.authorId))
    .where(and(eq(communityComment.postId, postId), isNull(communityComment.deletedAt), live()))
    .orderBy(asc(communityComment.createdAt))
    .limit(300);
  return rows.filter((r) => !blocked.has(r.c.authorId) && (!r.c.hiddenAt || r.c.authorId === viewer?.id));
}

async function today(db: Db, table: typeof communityPost | typeof communityComment, authorId: string) {
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(table)
    .where(and(eq(table.authorId, authorId), sql`${table.createdAt} > now() - interval '1 day'`))) as [{ n: number }];
  return n;
}

/** Nights in each town of a trip plan, in order: the planner's own route words ("baku2-gabala1-sheki1"). */
export function routeOfTrip(plan: { stays?: { town: string; checkIn: string; checkOut: string }[]; rides?: { from: string; to: string }[] }): string {
  const parts: string[] = [];
  const stays = [...(plan.stays ?? [])].sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  for (const s of stays) {
    if (!(s.town in TOWNS)) continue;
    const n = Math.max(0, Math.round((Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000));
    parts.push(`${s.town}${Math.min(n, 9)}`);
  }
  if (!parts.length) for (const r of plan.rides ?? []) if (r.to in TOWNS) parts.push(`${r.to}0`);
  return parts.slice(0, 10).join('-');
}

export type NewPhoto = { bytes: Uint8Array; type: string; width: number; height: number; small: Uint8Array; smallWidth: number; smallHeight: number };

export async function createPost(db: Db, me: Profile, input: z.infer<typeof PostInput>, photos: NewPhoto[], now = new Date()) {
  if ((await today(db, communityPost, me.userId)) >= POSTS_PER_DAY) throw new ApiError(429, 'too_many_posts', 'You have shared a lot today. Try again tomorrow.');
  const caption = scrub(lines(input.caption, 600));
  if (input.kind === 'post' && !caption.text && !photos.length) throw new ApiError(422, 'empty_post', 'Add a photo or write a line about the place.', [{ field: 'caption', message: 'Write a line about the place' }]);
  if (input.kind === 'story' && !photos.length) throw new ApiError(422, 'story_needs_photo', 'A story needs at least one photo.', [{ field: 'photos', message: 'Add a photo' }]);
  if (photos.length > 6) throw new ApiError(422, 'too_many_photos', 'Up to 6 photos in one post.');
  let attach: Attach | null = null;
  let booked = false;
  if (input.tripId) {
    const [t] = await db.select().from(trip).where(and(eq(trip.id, input.tripId), eq(trip.customerId, me.userId)));
    if (!t) throw notFound('trip');
    const plan = t.plan as Parameters<typeof routeOfTrip>[0];
    const route = routeOfTrip(plan);
    if (!route) throw new ApiError(422, 'trip_has_no_towns', 'This trip has no towns to share yet.');
    const days = Math.max(1, route.split('-').reduce((s, p) => s + Number(p.replace(/\D/g, '') || 0), 0) + 1);
    const names = route.split('-').map((p) => TOWNS[p.replace(/\d+/g, '') as keyof typeof TOWNS]?.name).filter(Boolean);
    attach = { kind: 'plan', title: `${days} days: ${[...new Set(names)].join(', ')}`, route, people: t.adults + t.children, days };
    // "Booked with Ride2Room" only where a real booking of this trip was paid.
    const [b] = await db
      .select({ id: booking.id })
      .from(booking)
      .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
      .where(and(eq(transferRequest.tripId, t.id), inArray(booking.status, ['paid', 'completed'])))
      .limit(1);
    booked = Boolean(b);
  }
  const cityId = input.city ? liveCities().find((c) => c.id === findCity(input.city)?.id)?.id : DEFAULT_CITY;
  if (!cityId) throw new ApiError(422, 'bad_city', 'Unknown city, or not open yet. See GET /api/v1/destinations.');
  const id = newId();
  await db.transaction(async (tx) => {
    // Files go in through the same transaction: the local database has one connection, so a second one would wait forever.
    const store = fileStore(tx as unknown as Db);
    await tx.insert(communityPost).values({
      id,
      authorId: me.userId,
      kind: input.kind,
      city: cityId,
      caption: caption.text,
      place: input.place === 'No place' ? '' : input.place,
      audience: input.audience,
      attach,
      booked,
      shownAt: input.showAfterLeaving ? null : now,
      createdAt: now,
    });
    let i = 0;
    for (const ph of photos) {
      const pid = newId();
      const key = `community/${id}/${pid}`;
      await store.put(key, { bytes: ph.bytes, type: ph.type });
      await store.put(`${key}-s`, { bytes: ph.small, type: ph.type });
      await tx.insert(communityPhoto).values({
        id: pid,
        postId: id,
        position: i++,
        fileKey: key,
        alt: `Photo ${i} from ${input.place === 'No place' ? 'a trip' : input.place}, by ${me.name}`,
        width: ph.width,
        height: ph.height,
      });
    }
    await record(tx, 'community_post', id, 'community_post.created', `user:${me.userId}`, { kind: input.kind, photos: photos.length, audience: input.audience, held: input.showAfterLeaving });
  });
  return { id, removed: caption.removed };
}

async function ownPost(db: Db, me: Profile, id: string) {
  const [p] = await db.select().from(communityPost).where(and(eq(communityPost.id, id), eq(communityPost.authorId, me.userId), isNull(communityPost.deletedAt)));
  if (!p) throw notFound('post');
  return p;
}

/** "I have left": a held post or story shows from now. */
export async function showNow(db: Db, me: Profile, id: string, now = new Date()) {
  const p = await ownPost(db, me, id);
  if (p.shownAt) return p;
  const [out] = await db.update(communityPost).set({ shownAt: now }).where(eq(communityPost.id, p.id)).returning();
  await record(db, 'community_post', p.id, 'community_post.shown', `user:${me.userId}`);
  return out!;
}

export async function deletePost(db: Db, me: Profile, id: string, now = new Date()) {
  const p = await ownPost(db, me, id);
  const photos = await db.select().from(communityPhoto).where(eq(communityPhoto.postId, p.id));
  const store = fileStore(db);
  for (const ph of photos) if (ph.fileKey) for (const k of [ph.fileKey, `${ph.fileKey}-s`]) await store.remove(k);
  await db.delete(communityPhoto).where(eq(communityPhoto.postId, p.id));
  // The words go with it; the row stays (deleted) so reports about it keep their history.
  await db.update(communityPost).set({ deletedAt: now, caption: '', attach: null }).where(eq(communityPost.id, p.id));
  await record(db, 'community_post', p.id, 'community_post.deleted', `user:${me.userId}`);
}

export async function like(db: Db, me: Profile, id: string, on: boolean) {
  const c = await getPost(db, { id: me.userId }, id);
  if (on) await db.insert(communityLike).values({ postId: c.post.id, userId: me.userId }).onConflictDoNothing();
  else await db.delete(communityLike).where(and(eq(communityLike.postId, c.post.id), eq(communityLike.userId, me.userId)));
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(communityLike).where(eq(communityLike.postId, c.post.id))) as [{ n: number }];
  return { liked: on, likes: n };
}

export async function save(db: Db, me: Profile, id: string, on: boolean) {
  const c = await getPost(db, { id: me.userId }, id);
  if (on) await db.insert(communitySave).values({ postId: c.post.id, userId: me.userId }).onConflictDoNothing();
  else await db.delete(communitySave).where(and(eq(communitySave.postId, c.post.id), eq(communitySave.userId, me.userId)));
  return { saved: on };
}

export const CommentInput = z.object({ text: z.string().min(1).max(300) }).strict();

export async function comment(db: Db, me: Profile, postId: string, text: string, now = new Date()) {
  const c = await getPost(db, { id: me.userId }, postId);
  if (c.post.kind === 'story') throw new ApiError(422, 'story_no_comments', 'Reply to a story in messages.');
  if ((await today(db, communityComment, me.userId)) >= COMMENTS_PER_DAY) throw new ApiError(429, 'too_many_comments', 'You have written a lot today. Try again tomorrow.');
  const clean = scrub(line(text, 300));
  if (!clean.text) throw new ApiError(422, 'empty_comment', 'Write something first.');
  const id = newId();
  const [row] = await db.insert(communityComment).values({ id, postId: c.post.id, authorId: me.userId, text: clean.text, createdAt: now }).returning();
  await record(db, 'community_post', c.post.id, 'community_comment.created', `user:${me.userId}`, { comment: id });
  return { comment: row!, removed: clean.removed };
}

export async function deleteComment(db: Db, me: Profile, id: string, now = new Date()) {
  const [c] = await db.select({ c: communityComment, p: communityPost }).from(communityComment).innerJoin(communityPost, eq(communityPost.id, communityComment.postId)).where(eq(communityComment.id, id));
  // The writer, or the owner of the post, may remove a comment.
  if (!c || c.c.deletedAt || (c.c.authorId !== me.userId && c.p.authorId !== me.userId)) throw notFound('comment');
  await db.update(communityComment).set({ deletedAt: now, text: '' }).where(eq(communityComment.id, id));
  await record(db, 'community_post', c.p.id, 'community_comment.deleted', `user:${me.userId}`, { comment: id });
}

/** The same reasons, in the same order, as the page's report form. */
export const REASONS = [
  'Spam or an advert',
  'False or misleading',
  'Rude or hateful',
  'Asks for contact details or payment outside Ride2Room',
  'Unsafe behaviour on a shared ride',
  'A photo of me or someone else without consent',
  'Something else',
] as const;
export const ReportInput = z
  .object({
    kind: z.enum(['post', 'story', 'comment', 'profile']),
    id: z.string().min(1).max(64),
    reason: z.enum(REASONS),
    note: z.string().max(500).default(''),
    alsoBlock: z.boolean().default(false),
  })
  .strict();

/** A report. Who reported stays private; three different reporters hide the post, story or comment until a person decides. */
export async function report(db: Db, me: Profile, input: z.infer<typeof ReportInput>, now = new Date()) {
  let about: string | null = null;
  if (input.kind === 'post' || input.kind === 'story') about = (await getPost(db, { id: me.userId }, input.id)).post.authorId;
  else if (input.kind === 'comment') {
    const [c] = await db.select().from(communityComment).where(and(eq(communityComment.id, input.id), isNull(communityComment.deletedAt)));
    if (!c) throw notFound('comment');
    await getPost(db, { id: me.userId }, c.postId);
    about = c.authorId;
  } else {
    const [p] = await db.select().from(communityProfile).where(eq(communityProfile.handle, input.id.toLowerCase()));
    if (!p) throw notFound('person');
    about = p.userId;
  }
  if (about === me.userId) throw new ApiError(422, 'own_content', 'You cannot report your own post. You can delete it.');
  const id = newId();
  const [row] = await db
    .insert(communityReport)
    .values({ id, kind: input.kind, targetId: input.kind === 'profile' ? input.id.toLowerCase() : input.id, aboutUserId: about, byUserId: me.userId, reason: input.reason, note: scrub(line(input.note, 500)).text, createdAt: now })
    .onConflictDoNothing()
    .returning();
  if (row) {
    await record(db, 'community_report', id, 'community_report.created', `user:${me.userId}`, { kind: input.kind, target: row.targetId, reason: input.reason });
    const [{ n }] = (await db
      .select({ n: sql<number>`count(distinct ${communityReport.byUserId})::int` })
      .from(communityReport)
      // Only accounts older than a few days count towards hiding: new email accounts are cheap to make.
      .innerJoin(user, eq(user.id, communityReport.byUserId))
      .where(
        and(
          eq(communityReport.kind, input.kind),
          eq(communityReport.targetId, row.targetId),
          eq(communityReport.status, 'open'),
          lt(user.createdAt, new Date(now.getTime() - HIDE_ACCOUNT_DAYS * 864e5)),
        ),
      )) as [{ n: number }];
    if (n >= HIDE_AT_REPORTS) await hide(db, input.kind, row.targetId, now, 'system');
  }
  if (input.alsoBlock && about) {
    await db.insert(communityBlock).values({ blockerId: me.userId, blockedId: about }).onConflictDoNothing();
    await db
      .delete(communityFollow)
      .where(or(and(eq(communityFollow.followerId, me.userId), eq(communityFollow.followeeId, about)), and(eq(communityFollow.followerId, about), eq(communityFollow.followeeId, me.userId))));
  }
  return { received: true, blocked: Boolean(input.alsoBlock && about) };
}

export async function hide(db: Db, kind: string, targetId: string, now: Date, actor: string) {
  if (kind === 'post' || kind === 'story') await db.update(communityPost).set({ hiddenAt: now }).where(and(eq(communityPost.id, targetId), isNull(communityPost.hiddenAt)));
  if (kind === 'comment') await db.update(communityComment).set({ hiddenAt: now }).where(and(eq(communityComment.id, targetId), isNull(communityComment.hiddenAt)));
  await record(db, kind === 'comment' ? 'community_comment' : 'community_post', targetId, 'community.hidden', actor, { kind });
}

/** The people who liked a post, newest first (the viewer sees no one they blocked). */
export async function likers(db: Db, viewer: Viewer, postId: string) {
  await getPost(db, viewer, postId);
  const blocked = await blockedBetween(db, viewer?.id ?? null);
  const rows = await db
    .select({ a: communityProfile })
    .from(communityLike)
    .innerJoin(communityProfile, eq(communityProfile.userId, communityLike.userId))
    .innerJoin(user, eq(user.id, communityLike.userId))
    .where(and(eq(communityLike.postId, postId), live()))
    .orderBy(desc(communityLike.createdAt))
    .limit(100);
  return rows.map((r) => r.a).filter((a) => !blocked.has(a.userId));
}

export async function myPending(db: Db, me: string) {
  return db
    .select()
    .from(communityPost)
    .where(and(eq(communityPost.authorId, me), isNull(communityPost.deletedAt), isNull(communityPost.shownAt)))
    .orderBy(desc(communityPost.createdAt));
}

