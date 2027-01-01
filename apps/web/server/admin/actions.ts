import { tripName } from '@/lib/trip';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { event, partnerApplication, partnerMember, provider, transferRequest } from '../db/schema';
import { sendNotice } from '../email';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { getSetting } from '../settings';
import type { Staff } from './access';

/**
 * What the team does on the work pages (ADR 0010). Every action is an event with the team member as actor;
 * nothing is overwritten without one. Prices and money are not changed here.
 */

const actor = (st: Staff) => `staff:${st.member.id}`;

async function openRequest(db: Db, id: string) {
  const [r] = await db.select().from(transferRequest).where(eq(transferRequest.id, id));
  if (!r) throw notFound('request');
  if (r.status !== 'open') throw new ApiError(409, 'request_closed', 'This request is no longer open.');
  return r;
}

export const RemindInput = z.object({ partner: z.string().min(1).max(80) }).strict();

/** Remind a company about an open request: their team gets a short email. Once per company per request. */
export async function remindPartner(db: Db, st: Staff, requestId: string, input: z.infer<typeof RemindInput>) {
  const r = await openRequest(db, requestId);
  const [p] = await db.select().from(provider).where(eq(provider.id, input.partner));
  if (!p || p.service !== 'transfer') throw notFound('partner');
  // The request row is locked while we look, so two quick presses send one reminder, not two.
  const already = await db.transaction(async (tx) => {
    const [row] = await tx.select({ status: transferRequest.status }).from(transferRequest).where(eq(transferRequest.id, r.id)).for('update');
    if (!row || row.status !== 'open') throw new ApiError(409, 'request_closed', 'This request is no longer open.');
    const [done] = await tx
      .select({ id: event.id })
      .from(event)
      .where(and(eq(event.entity, 'request'), eq(event.entityId, r.id), eq(event.type, 'request.reminded'), sql`${event.data}->>'partner' = ${p.id}`));
    if (done) return true;
    await record(tx, 'request', r.id, 'request.reminded', actor(st), { partner: p.id });
    return false;
  });
  if (already) return { reminded: true, already: true };
  const team = await db.select({ email: partnerMember.email }).from(partnerMember).where(and(eq(partnerMember.providerId, p.id), isNull(partnerMember.removedAt)));
  for (const m of team)
    await sendNotice(m.email, `A traveller is waiting: ${r.ref}`, `A request is waiting for your price: ${tripName(r)}. Open the partner panel at /partner#requests to send an offer.`);
  return { reminded: true, already: false };
}

/** Give an open request more time for offers, once, by the minutes set in the rules (rules.limits.extraMinutes). */
export async function moreTime(db: Db, st: Staff, requestId: string) {
  const r = await openRequest(db, requestId);
  const minutes = Number(await getSetting<number | null>(db, 'rules.limits.extraMinutes'));
  if (!(minutes > 0)) throw new ApiError(422, 'rule_not_set', 'Set "Minutes added by one press" in the rules first.');
  // The row is locked while we look, so two quick presses cannot both add time.
  const until = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(transferRequest).where(eq(transferRequest.id, r.id)).for('update');
    if (!row || row.status !== 'open') throw new ApiError(409, 'request_closed', 'This request is no longer open.');
    const [done] = await tx
      .select({ id: event.id })
      .from(event)
      .where(and(eq(event.entity, 'request'), eq(event.entityId, r.id), eq(event.type, 'request.more_time')));
    if (done) throw new ApiError(409, 'already_extended', 'This request already had more time.');
    const to = new Date(Math.max(Date.now(), row.offersCloseAt.getTime()) + minutes * 60000);
    await tx.update(transferRequest).set({ offersCloseAt: to }).where(eq(transferRequest.id, r.id));
    await record(tx, 'request', r.id, 'request.more_time', actor(st), { minutes, from: row.offersCloseAt.toISOString(), to: to.toISOString() });
    return to;
  });
  return { offersCloseAt: until, minutes };
}

/** Public mail services: sharing one of these says nothing about two companies being the same. */
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'mail.ru', 'yandex.ru', 'yandex.com', 'bk.ru', 'inbox.ru', 'list.ru', 'rambler.ru', 'mail.az', 'box.az']);

/** Let a company in: it becomes a partner and the person who applied can open the partner panel with their email. */
export async function approveApplication(db: Db, st: Staff, id: string) {
  const out = await db.transaction(async (tx) => {
    const [a] = await tx
      .update(partnerApplication)
      .set({ status: 'approved' })
      .where(and(eq(partnerApplication.id, id), eq(partnerApplication.status, 'new')))
      .returning();
    if (!a) {
      const [x] = await tx.select({ status: partnerApplication.status }).from(partnerApplication).where(eq(partnerApplication.id, id));
      if (!x) throw notFound('application');
      throw new ApiError(409, 'already_decided', `This application was already ${x.status}.`);
    }
    // The applicant must have shown the email is theirs, or anyone could make someone else's address a company owner.
    // A check made with the sample code on a test site only counts for a test team.
    if (!(a.emailCheck === 'code' || (a.emailCheck === 'sample_code' && st.member.sample)))
      throw new ApiError(409, 'email_not_checked', 'The applicant has not confirmed this email yet. It can be approved after they sign in with a code sent to it.');
    // One email works for one company in the partner panel: refuse rather than hide the new company.
    const [taken] = await tx.select({ id: partnerMember.id }).from(partnerMember).where(and(eq(partnerMember.email, a.email), isNull(partnerMember.removedAt)));
    if (taken) throw new ApiError(409, 'email_on_other_company', 'This email already works for another partner company. Ask them for another work email.');
    const providerId = newId();
    // A test team's decision only ever makes a sample company.
    // Invited by another company's link (ADR 0046): remembered on the new company, only between real companies (or
    // between sample ones on a test team), never a company inviting itself.
    const [by] = a.referCode
      ? await tx.select({ id: provider.id, sample: provider.sample }).from(provider).where(eq(provider.referCode, a.referCode.toUpperCase()))
      : [];
    let referredBy = by && by.sample === st.member.sample ? by.id : null;
    // A company cannot invite itself: the applicant's email (or its work-mail domain) on the inviting team drops the link.
    if (referredBy) {
      const team = await tx.select({ email: partnerMember.email }).from(partnerMember).where(eq(partnerMember.providerId, referredBy));
      const dom = (e: string) => e.split('@')[1]?.toLowerCase() ?? '';
      const mine = dom(a.email);
      if (team.some((m) => m.email.toLowerCase() === a.email.toLowerCase() || (!FREE_MAIL.has(mine) && dom(m.email) === mine))) {
        await record(tx, 'provider', providerId, 'referral.refused', actor(st), { by: referredBy, why: 'same_team' });
        referredBy = null;
      }
    }
    await tx.insert(provider).values({ id: providerId, name: a.company, service: a.service, sample: st.member.sample, referredBy });
    if (referredBy) await record(tx, 'provider', providerId, 'referral.linked', actor(st), { by: referredBy });
    // The database keeps one email on one team: a lost race with an invite gives the same 409, and nothing is saved.
    const [m] = await tx.insert(partnerMember).values({ id: newId(), providerId, email: a.email, role: 'owner', addedBy: actor(st) }).onConflictDoNothing().returning({ id: partnerMember.id });
    if (!m) throw new ApiError(409, 'email_on_other_company', 'This email already works for another partner company. Ask them for another work email.');
    await record(tx, 'partner_application', a.id, 'partner_application.approved', actor(st), { providerId });
    await record(tx, 'partner_member', providerId, 'partner_member.added', actor(st), { role: 'owner', from: 'application' });
    return { a, providerId };
  });
  await sendNotice(out.a.email, 'You can start with Ride2Room', 'Your company was checked. Sign in at /partner with this email to see requests and send prices.');
  return { providerId: out.providerId, status: 'approved' };
}

export const DeclineInput = z.object({ reason: z.string().trim().min(2).max(500) }).strict();

/** Say no to an application, with a reason that is kept in the history and sent to the applicant. */
export async function declineApplication(db: Db, st: Staff, id: string, input: z.infer<typeof DeclineInput>) {
  const [a] = await db
    .update(partnerApplication)
    .set({ status: 'declined' })
    .where(and(eq(partnerApplication.id, id), eq(partnerApplication.status, 'new')))
    .returning();
  if (!a) {
    const [x] = await db.select({ status: partnerApplication.status }).from(partnerApplication).where(eq(partnerApplication.id, id));
    if (!x) throw notFound('application');
    throw new ApiError(409, 'already_decided', `This application was already ${x.status}.`);
  }
  await record(db, 'partner_application', a.id, 'partner_application.declined', actor(st), { reason: input.reason });
  // Staff-written words only go to an address the applicant proved is theirs.
  if (a.emailCheck) await sendNotice(a.email, 'About your application to Ride2Room', `Thank you for applying. We cannot start now: ${input.reason}`);
  return { status: 'declined' };
}
