import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { knowledgeNote, provider, review } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import type { Staff } from './access';
import { refreshRating } from '../reviews';

/*
 * Content and moderation in the admin panel (ADR 0018).
 * - What Chista knows: short notes per city, written by the content team. Every change is a new version; the newest is
 *   used. Notes are facts for the assistant to tell travellers, never orders to it.
 * - Reported: reviews the team should look at before they stay up. Kept, or taken down (no longer shown); both recorded.
 */

const actor = (st: Staff) => `staff:${st.member.id}`;

/** The newest version of every note of a city. */
export async function notes(db: Db, city = 'baku') {
  const rows = await db.select().from(knowledgeNote).where(eq(knowledgeNote.city, city)).orderBy(knowledgeNote.slug, desc(knowledgeNote.version));
  const seen = new Set<string>();
  return rows
    .filter((r) => (seen.has(r.slug) ? false : (seen.add(r.slug), true)))
    .map((r) => ({ slug: r.slug, title: r.title, body: r.body, version: r.version, changedAt: r.version ? r.createdAt : null }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export const NoteInput = z.object({ body: z.string().trim().min(10, 'Write at least one sentence.').max(2000) }).strict();

export async function changeNote(db: Db, st: Staff, slug: string, input: z.infer<typeof NoteInput>) {
  return db.transaction(async (tx) => {
    // The newest version, locked, so two people saving at once make two versions in order.
    const [last] = await tx.select().from(knowledgeNote).where(eq(knowledgeNote.slug, slug)).orderBy(desc(knowledgeNote.version)).limit(1).for('update');
    if (!last) throw notFound('note');
    const id = newId();
    try {
      await tx.insert(knowledgeNote).values({ id, slug, version: last.version + 1, city: last.city, title: last.title, body: input.body, by: actor(st) });
    } catch (e) {
      // Only a second save of the same version is a 409; any other database fault stays a fault.
      const code = (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
      if (code === '23505') throw new ApiError(409, 'note_changed', 'Someone saved this note a moment ago. Reload it and try again.');
      throw e;
    }
    await record(tx, 'knowledge_note', slug, 'knowledge_note.changed', actor(st), { version: last.version + 1 });
    return { slug, version: last.version + 1 };
  });
}

/* ---------- Reported reviews ---------- */

// Contact details in a review invite booking outside Ride2Room: a phone number, an email or a link.
const CONTACT = /(\+?\d[\d\s().-]{7,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)|(https?:\/\/|www\.)/i;

export async function reported(db: Db) {
  const rows = await db
    .select({ r: review, company: provider.name })
    .from(review)
    .innerJoin(provider, eq(provider.id, review.providerId))
    .where(and(isNull(review.checkedAt), or(sql`${review.stars} <= 1`, sql`${review.text} ~* ${CONTACT.source}`)))
    .orderBy(desc(review.createdAt))
    .limit(100);
  return rows
    .filter(({ r }) => r.text.trim() || r.stars <= 1)
    .map(({ r, company }) => ({
      id: r.bookingId,
      kind: 'Review',
      on: company,
      stars: r.stars,
      text: r.text,
      why: CONTACT.test(r.text) ? 'Shares contact details to book outside Ride2Room' : 'One star: read it before it counts',
      from: 'Found by the review check',
      at: r.createdAt,
    }));
}

export const DecideInput = z.object({ decision: z.enum(['keep', 'down']) }).strict();

export async function decideReview(db: Db, st: Staff, bookingId: string, input: z.infer<typeof DecideInput>) {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(review).where(eq(review.bookingId, bookingId)).for('update');
    if (!r) throw notFound('review');
    if (r.checkedAt) throw new ApiError(409, 'already_decided', 'Somebody on the team already decided about this review.');
    const now = new Date();
    await tx
      .update(review)
      .set({ checkedAt: now, hiddenAt: input.decision === 'down' ? now : null })
      .where(eq(review.bookingId, bookingId));
    await record(tx, 'review', bookingId, input.decision === 'down' ? 'review.taken_down' : 'review.kept', actor(st));
    await refreshRating(tx as unknown as Db, r.providerId);
    return { decision: input.decision };
  });
}

/** Undo a decision just made (the panel's undo): the review goes back to the list. */
export async function undoReview(db: Db, st: Staff, bookingId: string) {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(review).where(eq(review.bookingId, bookingId)).for('update');
    if (!r) throw notFound('review');
    // Undo is for a decision just made: within 10 minutes of it.
    if (!r.checkedAt) throw new ApiError(409, 'not_decided', 'Nobody has decided on this review yet.');
    if (Date.now() - r.checkedAt.getTime() > 10 * 60_000) throw new ApiError(409, 'too_late_to_undo', 'This decision was made more than 10 minutes ago. Decide again instead.');
    await tx.update(review).set({ checkedAt: null, hiddenAt: null }).where(eq(review.bookingId, bookingId));
    await record(tx, 'review', bookingId, 'review.decision_undone', actor(st));
    await refreshRating(tx as unknown as Db, r.providerId);
    return { ok: true };
  });
}
