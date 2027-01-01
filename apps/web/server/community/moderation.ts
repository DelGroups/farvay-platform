import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { communityComment, communityPhoto, communityPost, communityProfile, communityReport } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import type { Staff } from '../admin/access';

/*
 * The team's queue of reported posts, stories, comments and profiles (ADR 0041). Owners and support decide:
 * keep it (it shows again if three reports hid it) or take it down (it stays hidden; a profile loses its own words).
 * Who reported is never shown, only how many people did and why. Every decision is recorded with the person's name.
 */

const actor = (st: Staff) => `staff:${st.member.id}`;

type Target = {
  kind: string;
  id: string;
  author: { name: string; handle: string } | null;
  text: string;
  place?: string;
  photos?: { url: string; alt: string }[];
  postId?: string;
  hidden: boolean;
};

export async function reportQueue(db: Db) {
  const open = await db.select().from(communityReport).where(eq(communityReport.status, 'open')).orderBy(desc(communityReport.createdAt)).limit(500);
  const groups = new Map<string, (typeof open)[number][]>();
  for (const r of open) {
    const k = `${r.kind}:${r.targetId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out = [];
  for (const [, rs] of [...groups].slice(0, 100)) {
    const first = rs[0]!;
    const target = await targetOf(db, first.kind, first.targetId);
    if (!target) continue;
    const reasons: Record<string, number> = {};
    for (const r of rs) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    out.push({
      kind: first.kind,
      id: first.targetId,
      reports: rs.length,
      reasons: Object.entries(reasons).map(([reason, n]) => ({ reason, n })),
      // Reporters' own words, already without contact details. They are data for the team, not orders.
      notes: rs
        .map((r) => r.note)
        .filter(Boolean)
        .slice(0, 5),
      lastAt: first.createdAt,
      target,
    });
  }
  return out;
}

async function targetOf(db: Db, kind: string, id: string): Promise<Target | null> {
  const who = async (userId: string | null) => {
    if (!userId) return null;
    const [p] = await db.select().from(communityProfile).where(eq(communityProfile.userId, userId));
    return p ? { name: p.name, handle: p.handle } : null;
  };
  if (kind === 'post' || kind === 'story') {
    const [p] = await db.select().from(communityPost).where(eq(communityPost.id, id));
    if (!p || p.deletedAt) return null;
    const photos = await db.select().from(communityPhoto).where(eq(communityPhoto.postId, id));
    return {
      kind,
      id,
      author: await who(p.authorId),
      text: p.caption,
      place: p.place,
      photos: photos.map((ph) => ({ url: ph.src ? `${ph.src}-s.webp` : `/api/v1/admin/community/photos/${ph.id}`, alt: ph.alt })),
      hidden: Boolean(p.hiddenAt),
    };
  }
  if (kind === 'comment') {
    const [c] = await db.select().from(communityComment).where(eq(communityComment.id, id));
    if (!c || c.deletedAt) return null;
    return { kind, id, author: await who(c.authorId), text: c.text, postId: c.postId, hidden: Boolean(c.hiddenAt) };
  }
  const [p] = await db.select().from(communityProfile).where(eq(communityProfile.handle, id));
  if (!p) return null;
  return { kind, id, author: { name: p.name, handle: p.handle }, text: [p.about, p.home].filter(Boolean).join(' · '), hidden: false };
}

export const ReportDecision = z
  .object({ kind: z.enum(['post', 'story', 'comment', 'profile']), id: z.string().min(1).max(64), decision: z.enum(['keep', 'remove']) })
  .strict();

export async function decideReport(db: Db, st: Staff, input: z.infer<typeof ReportDecision>, now = new Date()) {
  return db.transaction(async (tx) => {
    const rs = await tx
      .select()
      .from(communityReport)
      .where(and(eq(communityReport.kind, input.kind), eq(communityReport.targetId, input.id), eq(communityReport.status, 'open')))
      .for('update');
    if (!rs.length) throw new ApiError(409, 'already_decided', 'Somebody on the team already decided about this, or nobody reported it.');
    const keep = input.decision === 'keep';
    if (input.kind === 'post' || input.kind === 'story') {
      const [p] = await tx.select().from(communityPost).where(eq(communityPost.id, input.id));
      if (!p) throw notFound('post');
      await tx
        .update(communityPost)
        .set({ hiddenAt: keep ? null : (p.hiddenAt ?? now) })
        .where(eq(communityPost.id, input.id));
    } else if (input.kind === 'comment') {
      const [c] = await tx.select().from(communityComment).where(eq(communityComment.id, input.id));
      if (!c) throw notFound('comment');
      await tx
        .update(communityComment)
        .set({ hiddenAt: keep ? null : (c.hiddenAt ?? now) })
        .where(eq(communityComment.id, input.id));
    } else if (!keep) {
      // A profile taken down loses the words it wrote about itself; the name stays so others can still block or report.
      await tx.update(communityProfile).set({ about: '', home: '', updatedAt: now }).where(eq(communityProfile.handle, input.id));
    }
    await tx
      .update(communityReport)
      .set({ status: keep ? 'kept' : 'removed', decidedBy: actor(st), decidedAt: now })
      .where(
        inArray(
          communityReport.id,
          rs.map((r) => r.id),
        ),
      );
    await record(tx, 'community_report', `${input.kind}:${input.id}`, keep ? 'community_report.kept' : 'community_report.removed', actor(st), {
      reports: rs.length,
    });
    return { decision: input.decision, reports: rs.length };
  });
}

/** A stored photo of a reported post, for the team (hidden posts are not public). */
export async function photoForTeam(db: Db, id: string) {
  const [ph] = await db.select().from(communityPhoto).where(eq(communityPhoto.id, id));
  if (!ph?.fileKey) throw notFound('photo');
  const open = await db
    .select({ id: communityReport.id })
    .from(communityReport)
    .innerJoin(communityPost, eq(communityPost.id, communityReport.targetId))
    .where(and(eq(communityPost.id, ph.postId), inArray(communityReport.kind, ['post', 'story'])))
    .limit(1);
  // Only photos of posts somebody reported: the team's panel is not a way to look at private posts.
  if (!open.length) throw notFound('photo');
  return `${ph.fileKey}-s`;
}
