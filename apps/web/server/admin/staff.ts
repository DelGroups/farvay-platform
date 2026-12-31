import { randomInt } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, count, eq, gt, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { adminSession, backupCode, event, passkey, session, staffMember } from '../db/schema';
import { sendNotice } from '../email';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { rulesFor } from '../partner/service';
import { CODE_STEP_MINUTES, deviceStep, memberFor, ROLES, sessionLimits, type Role, type Staff } from './access';
import type { SignedIn } from './http';

/** The team, their devices and backup codes (ADR 0010). Who may call each function is set in its route. */

const CODES = 10;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I to misread
const FAILED_LIMIT = 5;

export async function adminMe(db: Db, st: Staff) {
  const limits = await sessionLimits(db);
  const [codes] = await db
    .select({ n: count() })
    .from(backupCode)
    .where(and(eq(backupCode.userId, st.userId), isNull(backupCode.usedAt)));
  const [devices] = await db.select({ n: count() }).from(passkey).where(eq(passkey.userId, st.userId));
  const checkedAt = st.state.checkedAt as Date;
  return {
    email: st.email,
    role: st.role,
    codesLeft: codes?.n ?? 0,
    devices: devices?.n ?? 0,
    session: {
      ...limits,
      startedAt: st.state.startedAt,
      checkedAt,
      freshUntil: new Date(checkedAt.getTime() + limits.freshMinutes * 60000),
      endsAt: new Date(st.state.startedAt.getTime() + limits.maxHours * 3600000),
    },
    rules: await rulesFor(db),
  };
}

/** Before the panel opens: what the signed-in person must do next (device check, add a device, or nothing). */
export async function nextStep(db: Db, s: SignedIn) {
  await memberFor(db, s.userId);
  const step = await deviceStep(db, s.userId, s.session);
  if (step.state?.checkedAt) return { step: 'open' as const };
  if (step.canAddDevice) return { step: 'add-device' as const };
  if (step.hasDevice && step.codeFresh) return { step: 'confirm-device' as const };
  return { step: 'sign-in-again' as const };
}

/* ---------- the team ---------- */

const RoleSchema = z.enum(ROLES);
export const InviteInput = z.object({ email: z.string().trim().toLowerCase().email().max(200), role: RoleSchema });
export const RoleInput = z.object({ role: RoleSchema });

export async function listStaff(db: Db, st: Staff) {
  const rows = await db
    .select()
    .from(staffMember)
    .where(and(isNull(staffMember.removedAt), eq(staffMember.sample, st.member.sample)))
    .orderBy(staffMember.createdAt);
  return Promise.all(
    rows.map(async (m) => {
      const [d] = m.userId ? await db.select({ n: count() }).from(passkey).where(eq(passkey.userId, m.userId)) : [{ n: 0 }];
      const [c] = m.userId
        ? await db
            .select({ n: count() })
            .from(backupCode)
            .where(and(eq(backupCode.userId, m.userId), isNull(backupCode.usedAt)))
        : [{ n: 0 }];
      return { id: m.id, email: m.email, role: m.role, joined: Boolean(m.userId), devices: d?.n ?? 0, codesLeft: c?.n ?? 0, addedAt: m.createdAt };
    }),
  );
}

export async function invite(db: Db, st: Staff, input: z.infer<typeof InviteInput>) {
  const [old] = await db.select().from(staffMember).where(eq(staffMember.email, input.email));
  if (old && !old.removedAt) throw new ApiError(409, 'already_on_team', 'This email is already on the team.');
  const id = old?.id ?? newId();
  // A test team invites only test people, so a test account never makes a real one.
  const values = { role: input.role, addedBy: st.userId, removedAt: null, sample: st.member.sample, userId: null, mayEnrol: true };
  if (old) await db.update(staffMember).set(values).where(eq(staffMember.id, id));
  else await db.insert(staffMember).values({ id, email: input.email, ...values });
  await record(db, 'staff_member', id, 'invited', st.userId, { role: input.role });
  await sendNotice(
    input.email,
    'You are invited to the Ride2Room team',
    'Sign in at /admin with this email. You will get a code by email, then add your device (face, fingerprint or screen lock).',
  );
  return { id, email: input.email, role: input.role };
}

/** Owners of the same kind (test owners count only among test owners). */
async function activeOwners(db: Db, sample: boolean) {
  const [r] = await db
    .select({ n: count() })
    .from(staffMember)
    .where(and(eq(staffMember.role, 'owner'), isNull(staffMember.removedAt), eq(staffMember.sample, sample)));
  return r?.n ?? 0;
}

/** A member of the same kind as the person acting: a test team never sees or changes real people. */
async function memberById(db: Db, st: Staff, id: string) {
  const [m] = await db
    .select()
    .from(staffMember)
    .where(and(eq(staffMember.id, id), isNull(staffMember.removedAt), eq(staffMember.sample, st.member.sample)));
  if (!m) throw notFound('team_member');
  return m;
}

const lastOwner = () => new ApiError(409, 'last_owner', 'The team needs at least one owner. Make someone else an owner first.');

export async function changeRole(db: Db, st: Staff, id: string, role: Role) {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const m = await memberById(t, st, id);
    if (m.role === role) return { id, role };
    if (m.role === 'owner' && (await activeOwners(t, m.sample)) <= 1) throw lastOwner();
    await tx.update(staffMember).set({ role }).where(eq(staffMember.id, id));
    await record(tx, 'staff_member', id, 'role.changed', st.userId, { from: m.role, to: role });
    return { id, role };
  });
}

/** Ends every session and removes every device and backup code of one person. */
async function lockOut(db: Db, userId: string) {
  await db.delete(session).where(eq(session.userId, userId));
  await db.delete(passkey).where(eq(passkey.userId, userId));
  await db.delete(backupCode).where(eq(backupCode.userId, userId));
}

export async function removeMember(db: Db, st: Staff, id: string) {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const m = await memberById(t, st, id);
    if (m.role === 'owner' && (await activeOwners(t, m.sample)) <= 1) throw lastOwner();
    await tx.update(staffMember).set({ removedAt: new Date() }).where(eq(staffMember.id, id));
    if (m.userId) await lockOut(t, m.userId);
    await record(tx, 'staff_member', id, 'removed', st.userId);
    return { id, removed: true };
  });
}

/** An owner resets someone's device (lost phone): old devices and codes stop working; they add a new device after an email code. */
export async function resetDevice(db: Db, st: Staff, id: string) {
  const m = await memberById(db, st, id);
  if (m.userId === st.userId) throw new ApiError(409, 'not_yourself', 'Use one of your backup codes for your own device.');
  if (m.userId) await lockOut(db, m.userId);
  await db.update(staffMember).set({ mayEnrol: true }).where(eq(staffMember.id, id));
  await record(db, 'staff_member', id, 'device.reset', st.userId);
  await sendNotice(m.email, 'Your Ride2Room device was reset', 'Sign in at /admin with an email code and add your device again. Then make new backup codes.');
  return { id, reset: true };
}

export async function signOutOthers(db: Db, st: Staff) {
  await db.delete(session).where(and(eq(session.userId, st.userId), ne(session.id, st.sessionId)));
  await record(db, 'staff_member', st.member.id, 'signed_out_elsewhere', st.userId);
  return { ok: true };
}

/* ---------- backup codes ---------- */

const pretty = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
const plain = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Ten new one-time codes, shown once; the old ones stop working. Only hashes are kept (scrypt, from Better Auth). */
export async function newBackupCodes(db: Db, st: Staff) {
  const codes = Array.from({ length: CODES }, () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''));
  const hashes = await Promise.all(codes.map((c) => hashPassword(c)));
  await db.transaction(async (tx) => {
    await tx.delete(backupCode).where(eq(backupCode.userId, st.userId));
    await tx.insert(backupCode).values(hashes.map((hash) => ({ id: newId(), userId: st.userId, hash })));
    await record(tx, 'staff_member', st.member.id, 'codes.made', st.userId);
  });
  return { codes: codes.map(pretty) };
}

export const RecoverInput = z.object({ code: z.string().trim().min(8).max(20) });

/**
 * A lost device: right after the email code, one backup code lets the person add a new device. All old devices and
 * other sessions stop working, and the other owners are told.
 */
export async function recover(db: Db, s: SignedIn, code: string) {
  const { member } = await memberFor(db, s.userId);
  if ((Date.now() - s.session.createdAt.getTime()) / 60000 > CODE_STEP_MINUTES)
    throw new ApiError(403, 'code_too_old', 'Sign in again with a new email code, then use the backup code.');
  const since = new Date(Date.now() - 15 * 60000);
  const [tries] = await db
    .select({ n: count() })
    .from(event)
    .where(and(eq(event.entity, 'staff_member'), eq(event.entityId, member.id), eq(event.type, 'codes.failed'), gt(event.at, since)));
  if ((tries?.n ?? 0) >= FAILED_LIMIT) throw new ApiError(429, 'too_many_tries', 'Too many wrong codes. Wait 15 minutes.');
  const wanted = plain(code);
  const open = await db
    .select()
    .from(backupCode)
    .where(and(eq(backupCode.userId, s.userId), isNull(backupCode.usedAt)));
  let hit: (typeof open)[number] | undefined;
  for (const c of open) if (!hit && (await verifyPassword({ hash: c.hash, password: wanted }))) hit = c;
  if (!hit) {
    await record(db, 'staff_member', member.id, 'codes.failed', s.userId);
    throw new ApiError(403, 'code_not_right', 'That backup code is not right, or it was used before.');
  }
  const used = await db
    .update(backupCode)
    .set({ usedAt: new Date() })
    .where(and(eq(backupCode.id, hit.id), isNull(backupCode.usedAt)))
    .returning();
  if (!used.length) throw new ApiError(403, 'code_not_right', 'That backup code was just used.');
  await db.delete(passkey).where(eq(passkey.userId, s.userId));
  await db.delete(session).where(and(eq(session.userId, s.userId), ne(session.id, s.session.id)));
  const now = new Date();
  await db
    .insert(adminSession)
    .values({ sessionId: s.session.id, userId: s.userId, startedAt: now, lastSeenAt: now, recoveredAt: now })
    .onConflictDoUpdate({ target: adminSession.sessionId, set: { recoveredAt: now, checkedAt: null } });
  await record(db, 'staff_member', member.id, 'codes.used', s.userId);
  const owners = await db
    .select()
    .from(staffMember)
    .where(and(eq(staffMember.role, 'owner'), isNull(staffMember.removedAt), ne(staffMember.id, member.id)));
  await Promise.all(
    owners.map((o) =>
      sendNotice(o.email, 'A Ride2Room backup code was used', `${member.email} used a backup code and is adding a new device. If this was not them, remove them from the team.`),
    ),
  );
  return { step: 'add-device' as const };
}
