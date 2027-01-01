import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { sandboxCodes } from '../auth';
import type { Db } from '../db';
import { driverAtWork, partnerDriver, partnerMember } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import type { Partner } from './service';

/*
 * The company's own team in the partner panel (ADR 0009): the owner invites a person by work email as a driver,
 * a dispatcher (staff) or another owner, and can take them off. The invited person signs in at /partner with a code sent
 * to that email. Nobody else changes the team; an email works for one company only.
 */

export const InviteInput = z
  .object({
    name: z.string().trim().min(2).max(40),
    email: z.string().trim().toLowerCase().email().max(120),
    role: z.enum(['driver', 'staff', 'owner']),
  })
  .strict();

const MAX_TEAM = 300;

function ownerOnly(p: Partner) {
  if (p.role !== 'owner') throw new ApiError(403, 'owner_only', 'Only an owner can change the team.');
  // The sample companies on the live site are opened by a demo email; their team is fixed there.
  if (p.company.sample && !sandboxCodes()) throw new ApiError(403, 'sample_team_fixed', 'The team of a sample company cannot be changed on this site.');
}

const view = (m: typeof partnerMember.$inferSelect, me: string) => ({ id: m.id, name: m.name || m.email.split('@')[0]!, email: m.email, role: m.role, you: m.email === me });

/** Owners and dispatchers see the team; a driver sees no one else's email. */
export async function teamOf(db: Db, p: Partner) {
  if (p.role === 'driver') throw new ApiError(403, 'role_cannot_see', 'Drivers see only their own rides.');
  const rows = await db
    .select()
    .from(partnerMember)
    .where(and(eq(partnerMember.providerId, p.company.id), isNull(partnerMember.removedAt)))
    .orderBy(asc(partnerMember.createdAt));
  return rows.map((m) => view(m, p.email.toLowerCase()));
}

export async function invite(db: Db, p: Partner, raw: z.input<typeof InviteInput>) {
  ownerOnly(p);
  const input = InviteInput.parse(raw);
  return db.transaction(async (tx) => {
    const [taken] = await tx
      .select({ providerId: partnerMember.providerId })
      .from(partnerMember)
      .where(and(eq(partnerMember.email, input.email), isNull(partnerMember.removedAt)));
    if (taken?.providerId === p.company.id) throw new ApiError(409, 'already_on_team', 'This person is already on your team.');
    // The same answer whatever company holds the email, so the panel never says who works where.
    if (taken) throw new ApiError(409, 'email_not_free', 'This email cannot join your team. Ask them for another work email.');
    const n = (await tx.select({ id: partnerMember.id }).from(partnerMember).where(and(eq(partnerMember.providerId, p.company.id), isNull(partnerMember.removedAt)))).length;
    if (n >= MAX_TEAM) throw new ApiError(422, 'team_full', `A team can have up to ${MAX_TEAM} people.`);
    const [m] = await tx
      .insert(partnerMember)
      .values({ id: newId(), providerId: p.company.id, email: input.email, role: input.role, name: input.name, addedBy: `user:${p.userId}` })
      .onConflictDoNothing()
      .returning();
    // Two invitations for one email at the same moment: the unique index lets only one through.
    if (!m) throw new ApiError(409, 'email_not_free', 'This email cannot join your team. Ask them for another work email.');
    await record(tx, 'partner_member', m!.id, 'member.invited', `user:${p.userId}`, { role: input.role, name: input.name });
    if (input.role === 'driver') await linkNewDriver(tx, p, m!.id, input.name);
    return view(m!, p.email.toLowerCase());
  });
}

export async function removeMember(db: Db, p: Partner, id: string) {
  ownerOnly(p);
  return db.transaction(async (tx) => {
    const team = await tx
      .select()
      .from(partnerMember)
      .where(and(eq(partnerMember.providerId, p.company.id), isNull(partnerMember.removedAt)))
      .for('update');
    const m = team.find((x) => x.id === id);
    if (!m) throw notFound('member');
    if (m.email === p.email.toLowerCase()) throw new ApiError(409, 'cannot_remove_yourself', 'Another owner can take you off the team.');
    if (m.role === 'owner' && team.filter((x) => x.role === 'owner').length <= 1) throw new ApiError(409, 'last_owner', 'A company keeps at least one owner.');
    await tx.update(partnerMember).set({ removedAt: new Date() }).where(and(eq(partnerMember.id, id), isNull(partnerMember.removedAt)));
    await record(tx, 'partner_member', id, 'member.removed', `user:${p.userId}`, {});
    // Their driver row stays on the company's list, without a sign-in, so it can be given to the next person invited.
    const linked = await tx.update(partnerDriver).set({ memberId: null }).where(eq(partnerDriver.memberId, id)).returning({ id: partnerDriver.id });
    for (const d of linked) await record(tx, 'partner_driver', d.id, 'partner_driver.unlinked', `user:${p.userId}`, { memberId: id, by: 'member_removed' });
    // Off the team means off the live map at once (ADR 0047).
    if (linked.length) await tx.delete(driverAtWork).where(inArray(driverAtWork.driverId, linked.map((d) => d.id)));
    return { removed: true };
  });
}

/**
 * "Invite a driver" (ADR 0042 review notes): the new driver sign-in is linked to the company's listed driver of the same
 * name that has no sign-in yet (when there is exactly one), or a new driver row is listed for them, so they see their own rides from the first day.
 */
async function linkNewDriver(tx: Parameters<Parameters<Db['transaction']>[0]>[0], p: Partner, memberId: string, name: string) {
  const same = await tx
    .select({ id: partnerDriver.id })
    .from(partnerDriver)
    .where(
      and(
        eq(partnerDriver.providerId, p.company.id),
        eq(partnerDriver.status, 'active'),
        isNull(partnerDriver.memberId),
        sql`lower(${partnerDriver.name}) = ${name.toLowerCase()}`,
      ),
    )
    .limit(2)
    .for('update');
  // Exactly one such row: it is theirs. Two drivers listed with that name: a new row, so nobody gets another's rides.
  if (same.length === 1) {
    await tx.update(partnerDriver).set({ memberId }).where(eq(partnerDriver.id, same[0]!.id));
    await record(tx, 'partner_driver', same[0]!.id, 'partner_driver.linked', `user:${p.userId}`, { memberId, by: 'invite' });
    return;
  }
  const n = (await tx.select({ id: partnerDriver.id }).from(partnerDriver).where(and(eq(partnerDriver.providerId, p.company.id), eq(partnerDriver.status, 'active')))).length;
  if (n >= 200) throw new ApiError(422, 'too_many_drivers', 'A company can list up to 200 drivers.');
  const [d] = await tx.insert(partnerDriver).values({ id: newId(), providerId: p.company.id, name, memberId, addedBy: `user:${p.userId}` }).returning();
  await record(tx, 'partner_driver', d!.id, 'driver.added', `user:${p.userId}`, { name, memberId, by: 'invite' });
}
