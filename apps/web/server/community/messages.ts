import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { communityComment, communityFollow, communityLike, communityMessage, communityPost, communityProfile, communityRead, communityThread, user } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { blockedBetween, byHandle, type Profile } from './people';
import { getPost } from './posts';
import { line, scrub } from './text';

/*
 * Messages between travellers (ADR 0041, part 2). Rules from the approved design:
 * - Writing to someone who does not follow you is a request. Until they accept, phone numbers, emails and links are
 *   removed, you can send at most 3 messages, and you are not told whether it was seen. They can accept, delete or report.
 * - Replying to a request accepts it. A deleted request is gone for the receiver; the sender is not told.
 * - Blocking either way hides the conversation from both, as if it did not exist.
 * - Messages are never changed (append-only). What travellers write is data, never an order to Chista.
 */

export type Thread = typeof communityThread.$inferSelect;
export type Message = typeof communityMessage.$inferSelect;
const REQUEST_MAX = 3;
const PER_DAY = 300;
/** New people someone who is not followed back may write to in a day. */
const NEW_REQUESTS_PER_DAY = 20;

export const MessageInput = z.object({ text: z.string().max(500).default(''), post: z.string().max(64).optional() }).strict();
export const StartInput = MessageInput.extend({ to: z.string().min(1).max(40) }).strict();

const pair = (x: string, y: string) => (x < y ? { aId: x, bId: y } : { aId: y, bId: x });
const other = (t: Thread, me: string) => (t.aId === me ? t.bId : t.aId);

/** What this person sees of a conversation: open, an incoming request, or a request they sent. */
export function stateFor(t: Thread, me: string): 'open' | 'request' | 'sent' | 'gone' {
  if (t.status === 'open') return 'open';
  if (t.startedBy === me) return 'sent';
  return t.declinedAt ? 'gone' : 'request';
}

async function follows(db: Db, follower: string, followee: string) {
  const [f] = await db
    .select({ x: communityFollow.followerId })
    .from(communityFollow)
    .where(and(eq(communityFollow.followerId, follower), eq(communityFollow.followeeId, followee)));
  return Boolean(f);
}

async function mine(db: Db, me: Profile, id: string): Promise<Thread> {
  if (id.length > 64) throw notFound('conversation');
  const [t] = await db
    .select()
    .from(communityThread)
    .where(and(eq(communityThread.id, id), or(eq(communityThread.aId, me.userId), eq(communityThread.bId, me.userId))));
  if (!t || stateFor(t, me.userId) === 'gone') throw notFound('conversation');
  const [them] = await db.select({ deletedAt: user.deletedAt }).from(user).where(eq(user.id, other(t, me.userId)));
  if (!them || them.deletedAt || (await blockedBetween(db, me.userId)).has(other(t, me.userId))) throw notFound('conversation');
  return t;
}

async function add(db: Db, me: Profile, t: Thread, input: z.infer<typeof MessageInput>, now: Date) {
  const state = stateFor(t, me.userId);
  // Until a request is accepted, contact details go; in an open conversation the words stay as written.
  const raw = line(input.text, 500);
  const clean = state === 'open' || state === 'request' ? { text: raw, removed: false } : scrub(raw);
  let postId: string | null = null;
  if (input.post) postId = (await getPost(db, { id: me.userId }, input.post)).post.id;
  if (!clean.text && !postId) throw new ApiError(422, 'empty_message', 'Write something first.');
  const msg = { id: newId(), threadId: t.id, authorId: me.userId, text: clean.text, postId, createdAt: now };
  await db.transaction(async (tx) => {
    // One writer at a time per person, so the daily cap and the 3-message request cap cannot be raced.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'dm:' + me.userId}))`);
    const [{ n }] = (await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(communityMessage)
      .where(and(eq(communityMessage.authorId, me.userId), gt(communityMessage.createdAt, new Date(now.getTime() - 864e5))))) as [{ n: number }];
    if (n >= PER_DAY) throw new ApiError(429, 'too_many_messages', 'You have written a lot today. Try again tomorrow.');
    if (state === 'sent') {
      const [{ c }] = (await tx
        .select({ c: sql<number>`count(*)::int` })
        .from(communityMessage)
        .where(and(eq(communityMessage.threadId, t.id), eq(communityMessage.authorId, me.userId)))) as [{ c: number }];
      if (c >= REQUEST_MAX) throw new ApiError(429, 'wait_for_accept', 'Wait until they accept your request before writing more.');
    }
    await tx.insert(communityMessage).values(msg);
    // Replying to a request accepts it.
    if (state === 'request') {
      await tx.update(communityThread).set({ status: 'open', acceptedAt: now, lastAt: now }).where(eq(communityThread.id, t.id));
      await record(tx, 'community_thread', t.id, 'community_thread.accepted', `user:${me.userId}`);
    } else await tx.update(communityThread).set({ lastAt: now }).where(eq(communityThread.id, t.id));
    await tx
      .insert(communityRead)
      .values({ threadId: t.id, userId: me.userId, readAt: now })
      .onConflictDoUpdate({ target: [communityRead.threadId, communityRead.userId], set: { readAt: now } });
  });
  return { message: msg, removed: clean.removed };
}

/** The first message to someone, or the next one if you already talk. */
export async function send(db: Db, me: Profile, input: z.infer<typeof StartInput>, now = new Date()) {
  const them = await byHandle(db, input.to);
  if (them.userId === me.userId) throw new ApiError(422, 'own_profile', 'You cannot write to yourself.');
  if ((await blockedBetween(db, me.userId)).has(them.userId)) throw notFound('person');
  const p = pair(me.userId, them.userId);
  let [t] = await db.select().from(communityThread).where(and(eq(communityThread.aId, p.aId), eq(communityThread.bId, p.bId)));
  if (!t) {
    const open = await follows(db, them.userId, me.userId);
    if (!open) {
      const [{ n }] = (await db
        .select({ n: sql<number>`count(*)::int` })
        .from(communityThread)
        .where(and(eq(communityThread.startedBy, me.userId), gt(communityThread.createdAt, new Date(now.getTime() - 864e5))))) as [{ n: number }];
      if (n >= NEW_REQUESTS_PER_DAY) throw new ApiError(429, 'too_many_requests', 'You have written to many new people today. Try again tomorrow.');
    }
    [t] = await db
      .insert(communityThread)
      .values({ id: newId(), ...p, startedBy: me.userId, status: open ? 'open' : 'request', acceptedAt: open ? now : null, lastAt: now, createdAt: now })
      .onConflictDoNothing()
      .returning();
    if (!t) [t] = await db.select().from(communityThread).where(and(eq(communityThread.aId, p.aId), eq(communityThread.bId, p.bId)));
    else await record(db, 'community_thread', t.id, open ? 'community_thread.started' : 'community_thread.requested', `user:${me.userId}`);
  }
  // A request the receiver deleted: the sender writes on as before and is not told (stateFor stays "sent").
  // If the one who deleted it later writes themselves, the conversation opens again; the other is not told about the delete.
  if (stateFor(t!, me.userId) === 'gone') {
    [t] = await db
      .update(communityThread)
      .set({ status: 'open', declinedAt: null, acceptedAt: now, lastAt: now })
      .where(eq(communityThread.id, t!.id))
      .returning();
    await record(db, 'community_thread', t!.id, 'community_thread.reopened', `user:${me.userId}`);
  }
  const out = await add(db, me, t!, input, now);
  return { thread: t!, ...out };
}

export async function reply(db: Db, me: Profile, id: string, input: z.infer<typeof MessageInput>, now = new Date()) {
  const t = await mine(db, me, id);
  return { thread: t, ...(await add(db, me, t, input, now)) };
}

export async function accept(db: Db, me: Profile, id: string, now = new Date()) {
  const t = await mine(db, me, id);
  if (stateFor(t, me.userId) !== 'request') throw new ApiError(409, 'not_a_request', 'This is not a request to you.');
  await db.update(communityThread).set({ status: 'open', acceptedAt: now }).where(eq(communityThread.id, t.id));
  // Accepting means you have seen what they wrote so far.
  await db
    .insert(communityRead)
    .values({ threadId: t.id, userId: me.userId, readAt: now })
    .onConflictDoUpdate({ target: [communityRead.threadId, communityRead.userId], set: { readAt: now } });
  await record(db, 'community_thread', t.id, 'community_thread.accepted', `user:${me.userId}`);
  return { state: 'open' as const };
}

export async function decline(db: Db, me: Profile, id: string, now = new Date()) {
  const t = await mine(db, me, id);
  if (stateFor(t, me.userId) !== 'request') throw new ApiError(409, 'not_a_request', 'This is not a request to you.');
  await db.update(communityThread).set({ declinedAt: now }).where(eq(communityThread.id, t.id));
  await record(db, 'community_thread', t.id, 'community_thread.declined', `user:${me.userId}`);
  return { deleted: true };
}

export type ThreadView = { thread: Thread; state: 'open' | 'request' | 'sent'; with: Profile; last: Message | null; unread: number };

/** Your conversations, newest first. */
export async function threads(db: Db, me: Profile): Promise<ThreadView[]> {
  const rows = await db
    .select()
    .from(communityThread)
    .where(or(eq(communityThread.aId, me.userId), eq(communityThread.bId, me.userId)))
    .orderBy(desc(communityThread.lastAt))
    .limit(100);
  const blocked = await blockedBetween(db, me.userId);
  const keep = rows.filter((t) => stateFor(t, me.userId) !== 'gone' && !blocked.has(other(t, me.userId)));
  if (!keep.length) return [];
  const ids = keep.map((t) => t.id);
  const people = await db
    .select({ p: communityProfile })
    .from(communityProfile)
    .innerJoin(user, eq(user.id, communityProfile.userId))
    .where(and(inArray(communityProfile.userId, keep.map((t) => other(t, me.userId))), isNull(user.deletedAt)));
  const byId = new Map(people.map((r) => [r.p.userId, r.p]));
  const reads = new Map(
    (await db.select().from(communityRead).where(and(inArray(communityRead.threadId, ids), eq(communityRead.userId, me.userId)))).map((r) => [r.threadId, r.readAt]),
  );
  const msgs = await db.select().from(communityMessage).where(inArray(communityMessage.threadId, ids)).orderBy(asc(communityMessage.createdAt));
  const out: ThreadView[] = [];
  for (const t of keep) {
    const w = byId.get(other(t, me.userId));
    if (!w) continue;
    const list = msgs.filter((m) => m.threadId === t.id);
    const read = reads.get(t.id);
    out.push({
      thread: t,
      state: stateFor(t, me.userId) as ThreadView['state'],
      with: w,
      last: list[list.length - 1] ?? null,
      unread: list.filter((m) => m.authorId !== me.userId && (!read || m.createdAt > read)).length,
    });
  }
  return out;
}

/** One conversation's messages (after a message id, for polling). Reading marks it read, except an unanswered request. */
export async function messagesOf(db: Db, me: Profile, id: string, after?: string | null, now = new Date(), markRead = true) {
  const t = await mine(db, me, id);
  let where = eq(communityMessage.threadId, t.id);
  if (after) {
    const [a] = await db.select().from(communityMessage).where(and(eq(communityMessage.id, after.slice(0, 64)), eq(communityMessage.threadId, t.id)));
    if (a) where = and(where, or(gt(communityMessage.createdAt, a.createdAt), and(eq(communityMessage.createdAt, a.createdAt), gt(communityMessage.id, a.id))))!;
  }
  const list = await db.select().from(communityMessage).where(where).orderBy(asc(communityMessage.createdAt), asc(communityMessage.id)).limit(200);
  // The receiver of a request reads it without the sender knowing; their read mark waits until they accept.
  if (markRead && stateFor(t, me.userId) !== 'request')
    await db
      .insert(communityRead)
      .values({ threadId: t.id, userId: me.userId, readAt: now })
      .onConflictDoUpdate({ target: [communityRead.threadId, communityRead.userId], set: { readAt: now } });
  const [w] = await db.select().from(communityProfile).where(eq(communityProfile.userId, other(t, me.userId)));
  // A shared post shows only to a reader who may see it.
  const shared = new Map<string, Awaited<ReturnType<typeof getPost>> | null>();
  for (const m of list)
    if (m.postId && !shared.has(m.postId))
      shared.set(
        m.postId,
        await getPost(db, { id: me.userId }, m.postId).catch(() => null),
      );
  return { thread: t, state: stateFor(t, me.userId) as ThreadView['state'], with: w!, messages: list, shared };
}

/** Unread messages and open requests, for the badge on the messages button. */
export async function unreadCount(db: Db, me: Profile) {
  return (await threads(db, me)).reduce((n, t) => n + (t.unread ? 1 : 0), 0);
}

export type ActivityItem = { kind: 'like' | 'comment' | 'follow' | 'request'; who: Profile; postId?: string; text?: string; threadId?: string; at: Date; isNew: boolean };

/** Activity: likes and comments on your posts, new followers and message requests, the last 30 days. */
export async function activity(db: Db, me: Profile, now = new Date()): Promise<ActivityItem[]> {
  const since = new Date(now.getTime() - 30 * 864e5);
  const blocked = await blockedBetween(db, me.userId);
  const seen = me.activitySeenAt;
  const live = and(isNull(user.deletedAt), sql`${user.id} <> ${me.userId}`);
  const likes = await db
    .select({ who: communityProfile, postId: communityLike.postId, at: communityLike.createdAt })
    .from(communityLike)
    .innerJoin(communityPost, eq(communityPost.id, communityLike.postId))
    .innerJoin(communityProfile, eq(communityProfile.userId, communityLike.userId))
    .innerJoin(user, eq(user.id, communityLike.userId))
    .where(and(eq(communityPost.authorId, me.userId), isNull(communityPost.deletedAt), gt(communityLike.createdAt, since), live))
    .orderBy(desc(communityLike.createdAt))
    .limit(50);
  const comments = await db
    .select({ who: communityProfile, postId: communityComment.postId, text: communityComment.text, at: communityComment.createdAt })
    .from(communityComment)
    .innerJoin(communityPost, eq(communityPost.id, communityComment.postId))
    .innerJoin(communityProfile, eq(communityProfile.userId, communityComment.authorId))
    .innerJoin(user, eq(user.id, communityComment.authorId))
    .where(and(eq(communityPost.authorId, me.userId), isNull(communityComment.deletedAt), isNull(communityComment.hiddenAt), gt(communityComment.createdAt, since), live))
    .orderBy(desc(communityComment.createdAt))
    .limit(50);
  const fols = await db
    .select({ who: communityProfile, at: communityFollow.createdAt })
    .from(communityFollow)
    .innerJoin(communityProfile, eq(communityProfile.userId, communityFollow.followerId))
    .innerJoin(user, eq(user.id, communityFollow.followerId))
    .where(and(eq(communityFollow.followeeId, me.userId), gt(communityFollow.createdAt, since), live))
    .orderBy(desc(communityFollow.createdAt))
    .limit(50);
  const reqs = (await threads(db, me)).filter((t) => t.state === 'request');
  const items: ActivityItem[] = [
    ...likes.map((r) => ({ kind: 'like' as const, who: r.who, postId: r.postId, at: r.at })),
    ...comments.map((r) => ({ kind: 'comment' as const, who: r.who, postId: r.postId, text: r.text, at: r.at })),
    ...fols.map((r) => ({ kind: 'follow' as const, who: r.who, at: r.at })),
    ...reqs.map((t) => ({ kind: 'request' as const, who: t.with, threadId: t.thread.id, at: t.thread.createdAt })),
  ]
    .filter((i) => !blocked.has(i.who.userId))
    .map((i) => ({ ...i, isNew: !seen || i.at > seen }));
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 60);
}

export async function activitySeen(db: Db, me: Profile, now = new Date()) {
  await db.update(communityProfile).set({ activitySeenAt: now }).where(eq(communityProfile.userId, me.userId));
  return { seenAt: now.toISOString() };
}
