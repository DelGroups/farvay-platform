import { and, eq, inArray, or } from 'drizzle-orm';
import type { Db } from '../db';
import {
  communityBlock,
  communityComment,
  communityFollow,
  communityMessage,
  communityThread,
  communityLike,
  communityPhoto,
  communityPost,
  communityProfile,
  communityReport,
  communitySave,
  shareAsk,
  shareGroup,
  shareIntent,
  shareMessage,
  shareSeat,
} from '../db/schema';
import { onLeave } from './sharing-book';
import { fileStore } from '../storage';

/*
 * Community data in "Download my data" and in the wipe 30 days after an account is deleted (ADR 0041, ADR 0008).
 * While an account is deleted but can still come back, its profile, posts and comments are not shown to anyone.
 */

export async function exportCommunity(db: Db, userId: string) {
  const [profile] = await db.select().from(communityProfile).where(eq(communityProfile.userId, userId));
  if (!profile) return null;
  const posts = await db.select().from(communityPost).where(eq(communityPost.authorId, userId)).orderBy(communityPost.createdAt);
  const photos = posts.length
    ? await db
        .select()
        .from(communityPhoto)
        .where(
          inArray(
            communityPhoto.postId,
            posts.map((p) => p.id),
          ),
        )
    : [];
  return {
    profile,
    posts: posts.map((p) => ({
      ...p,
      photos: photos
        .filter((ph) => ph.postId === p.id)
        .map((ph) => ({ id: ph.id, alt: ph.alt, width: ph.width, height: ph.height, url: `/api/v1/community/photos/${ph.id}` })),
    })),
    comments: await db.select().from(communityComment).where(eq(communityComment.authorId, userId)),
    likes: await db.select({ postId: communityLike.postId, at: communityLike.createdAt }).from(communityLike).where(eq(communityLike.userId, userId)),
    saved: await db.select({ postId: communitySave.postId, at: communitySave.createdAt }).from(communitySave).where(eq(communitySave.userId, userId)),
    following: (
      await db
        .select({ h: communityProfile.handle })
        .from(communityFollow)
        .innerJoin(communityProfile, eq(communityProfile.userId, communityFollow.followeeId))
        .where(eq(communityFollow.followerId, userId))
    ).map((r) => r.h),
    blocked: (
      await db
        .select({ h: communityProfile.handle })
        .from(communityBlock)
        .innerJoin(communityProfile, eq(communityProfile.userId, communityBlock.blockedId))
        .where(eq(communityBlock.blockerId, userId))
    ).map((r) => r.h),
    // Messages they wrote (the other person's words are theirs, so they are not in this file).
    messagesWritten: await db
      .select({ thread: communityMessage.threadId, text: communityMessage.text, post: communityMessage.postId, at: communityMessage.createdAt })
      .from(communityMessage)
      .where(eq(communityMessage.authorId, userId)),
    // Trip sharing: their roads and days, requests they sent and what they wrote in group chats.
    sharing: await db
      .select({ id: shareIntent.id, from: shareIntent.fromPlace, to: shareIntent.toPlace, day: shareIntent.day, people: shareIntent.people, bags: shareIntent.bags, area: shareIntent.area, status: shareIntent.status, at: shareIntent.createdAt })
      .from(shareIntent)
      .where(eq(shareIntent.userId, userId)),
    sharingRequests: await db
      .select({ sharing: shareAsk.intentId, message: shareAsk.message, status: shareAsk.status, at: shareAsk.createdAt })
      .from(shareAsk)
      .innerJoin(shareIntent, eq(shareIntent.id, shareAsk.intentId))
      .where(eq(shareIntent.userId, userId)),
    sharedCarParts: await db.select({ group: shareSeat.groupId, seats: shareSeat.seats, amountMinor: shareSeat.amountMinor, currency: shareSeat.currency, status: shareSeat.status, at: shareSeat.createdAt }).from(shareSeat).where(eq(shareSeat.userId, userId)),
    groupMessagesWritten: await db.select({ group: shareMessage.groupId, text: shareMessage.text, at: shareMessage.createdAt }).from(shareMessage).where(eq(shareMessage.authorId, userId)),
    // Reports they made: what and why, never who else reported.
    reportsMade: await db
      .select({
        kind: communityReport.kind,
        target: communityReport.targetId,
        reason: communityReport.reason,
        note: communityReport.note,
        status: communityReport.status,
        at: communityReport.createdAt,
      })
      .from(communityReport)
      .where(eq(communityReport.byUserId, userId)),
  };
}

/** The wipe: photos, posts, comments, likes, follows, blocks and the profile go; reports they made lose their words. */
export async function purgeCommunity(db: Db, ids: string[]) {
  if (!ids.length) return;
  const posts = await db.select({ id: communityPost.id }).from(communityPost).where(inArray(communityPost.authorId, ids));
  if (posts.length) {
    const store = fileStore(db);
    for (const ph of await db
      .select()
      .from(communityPhoto)
      .where(
        inArray(
          communityPhoto.postId,
          posts.map((p) => p.id),
        ),
      )) {
      if (ph.fileKey) {
        await store.remove(ph.fileKey);
        await store.remove(`${ph.fileKey}-s`);
      }
    }
    // Photos, likes, saves and comments on their posts go with the posts (cascade).
    await db.delete(communityPost).where(inArray(communityPost.authorId, ids));
  }
  await db.delete(communityComment).where(inArray(communityComment.authorId, ids));
  // Their conversations go for both sides (messages and read marks with them).
  await db.delete(communityThread).where(or(inArray(communityThread.aId, ids), inArray(communityThread.bId, ids)));
  // Trip sharing: their sharing, requests and chat lines go; a group left with fewer than two travellers ends.
  // A group still choosing or paying lets every part go and picks again; in a booked car their seat is simply given up.
  const inGroups = (await db.select({ id: shareIntent.id, g: shareIntent.groupId }).from(shareIntent).where(inArray(shareIntent.userId, ids))).filter((r): r is { id: string; g: string } => Boolean(r.g));
  const groups = inGroups.map((r) => r.g);
  await db.delete(shareMessage).where(inArray(shareMessage.authorId, ids));
  await db.update(shareIntent).set({ groupId: null }).where(inArray(shareIntent.userId, ids));
  for (const r of inGroups) await onLeave(db, r.g, r.id, new Date()).catch(() => null); // a car being booked right now keeps its parts
  await db.delete(shareSeat).where(inArray(shareSeat.userId, ids));
  await db.delete(shareIntent).where(inArray(shareIntent.userId, ids));
  for (const g of new Set(groups)) {
    const [row] = await db.select({ status: shareGroup.status }).from(shareGroup).where(eq(shareGroup.id, g));
    if (row?.status === 'booked') continue;
    const left = await db.select({ id: shareIntent.id }).from(shareIntent).where(and(eq(shareIntent.groupId, g), eq(shareIntent.status, 'on')));
    if (left.length < 2) {
      await db.update(shareIntent).set({ groupId: null }).where(eq(shareIntent.groupId, g));
      await db.update(shareGroup).set({ status: 'ended' }).where(eq(shareGroup.id, g));
    }
  }
  await db.delete(communityLike).where(inArray(communityLike.userId, ids));
  await db.delete(communitySave).where(inArray(communitySave.userId, ids));
  await db.delete(communityFollow).where(or(inArray(communityFollow.followerId, ids), inArray(communityFollow.followeeId, ids)));
  await db.delete(communityBlock).where(or(inArray(communityBlock.blockerId, ids), inArray(communityBlock.blockedId, ids)));
  await db.update(communityReport).set({ note: '' }).where(inArray(communityReport.byUserId, ids));
  // Open reports about them have nothing left to look at.
  await db
    .update(communityReport)
    .set({ status: 'removed', decidedBy: 'system', decidedAt: new Date() })
    .where(and(inArray(communityReport.aboutUserId, ids), eq(communityReport.status, 'open')));
  await db.delete(communityProfile).where(inArray(communityProfile.userId, ids));
}
