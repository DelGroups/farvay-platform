import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { sandboxCodes } from '../auth';
import type { Db } from '../db';
import { adminSession, passkey, session, setting, staffMember, user } from '../db/schema';
import { ApiError } from '../errors';

/**
 * Who may use the admin panel, and how (ADR 0010). Everything here runs on the server for every call:
 * 1. an email code signs the person in (a normal session);
 * 2. a device check (passkey: face, fingerprint or screen lock) marks that session as an admin session;
 * 3. the admin session ends by itself when unused (idleMinutes) or too old (maxHours), counted on the server;
 * 4. sensitive actions need a device check from the last freshMinutes, and a payout needs one of its own every time;
 * 5. the role (owner, support, money, content) is checked on every call.
 */

export const ROLES = ['owner', 'support', 'money', 'content'] as const;
export type Role = (typeof ROLES)[number];

/** Used only when the settings table has no value. Safety values, not business numbers. */
const SESSION_DEFAULTS = { idleMinutes: 30, maxHours: 12, freshMinutes: 5 };
/** After the email code, this long to finish the device check (or add the first device). */
export const CODE_STEP_MINUTES = 10;
/** A payout must follow its own device check within this long. */
const PAYOUT_CHECK_MINUTES = 2;

export type Member = typeof staffMember.$inferSelect;
export type Staff = {
  userId: string;
  email: string;
  role: Role;
  member: Member;
  sessionId: string;
  state: typeof adminSession.$inferSelect;
};

export async function sessionLimits(db: Db) {
  const keys = Object.keys(SESSION_DEFAULTS).map((k) => `rules.session.${k}`);
  const rows = await db.select().from(setting).where(or(...keys.map((k) => eq(setting.key, k))));
  const out = { ...SESSION_DEFAULTS };
  for (const r of rows) {
    const k = r.key.slice('rules.session.'.length) as keyof typeof SESSION_DEFAULTS;
    const n = Number(r.value);
    if (Number.isFinite(n) && n > 0) out[k] = n;
  }
  return out;
}

const notStaff = () => new ApiError(403, 'not_staff', 'This account is not on the Ride2Room team. An owner must invite your work email.');

/**
 * The team member behind a signed-in user, or an error. On a test site that accepts the sample code 123456 only sample
 * members (made for tests) open; on a real site sample members never open.
 */
export async function memberFor(db: Db, userId: string): Promise<{ member: Member; email: string }> {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u || !u.emailVerified || u.isAnonymous || u.deletedAt) throw notStaff();
  const email = u.email.toLowerCase();
  const [m] = await db
    .select()
    .from(staffMember)
    .where(and(eq(staffMember.email, email), isNull(staffMember.removedAt)));
  if (!m) throw notStaff();
  if (m.userId && m.userId !== u.id) throw notStaff();
  if (sandboxCodes() !== m.sample)
    throw new ApiError(
      403,
      'panel_closed_here',
      m.sample ? 'This test account does not open on a real site.' : 'The admin panel does not open on a test site that accepts sample sign-in codes.',
    );
  if (!m.userId) await db.update(staffMember).set({ userId: u.id }).where(eq(staffMember.id, m.id));
  return { member: { ...m, userId: u.id }, email };
}

const minutes = (ms: number) => ms / 60000;

/** Ends one sign-in session at once (the cookie it belongs to stops working). */
export async function endSession(db: Db, sessionId: string) {
  await db.delete(session).where(eq(session.id, sessionId));
}

/** Where a signed-in team member stands before the panel opens. */
export async function deviceStep(db: Db, userId: string, s: { id: string; createdAt: Date }) {
  const [state] = await db.select().from(adminSession).where(eq(adminSession.sessionId, s.id));
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(passkey).where(eq(passkey.userId, userId));
  const n = row?.n ?? 0;
  const codeFresh = minutes(Date.now() - s.createdAt.getTime()) <= CODE_STEP_MINUTES;
  return {
    state,
    hasDevice: n > 0,
    /** The email code is recent enough to finish the device check. */
    codeFresh,
    canAddDevice: await mayAddDevice(db, userId, s, state),
  };
}

/**
 * Adding a device is allowed: right after the email code for a member an owner invited or reset (staff_member.mayEnrol);
 * right after a backup code; or, to add one more, after a fresh device check.
 */
async function mayAddDevice(db: Db, userId: string, s: { id: string; createdAt: Date }, state: typeof adminSession.$inferSelect | undefined) {
  const now = Date.now();
  if (state?.recoveredAt && minutes(now - state.recoveredAt.getTime()) <= CODE_STEP_MINUTES) return true;
  if (!state && minutes(now - s.createdAt.getTime()) <= CODE_STEP_MINUTES) {
    const [m] = await db
      .select({ mayEnrol: staffMember.mayEnrol })
      .from(staffMember)
      .where(and(eq(staffMember.userId, userId), isNull(staffMember.removedAt)));
    if (m?.mayEnrol) return true;
  }
  if (state?.checkedAt) {
    const { freshMinutes } = await sessionLimits(db);
    return minutes(now - state.checkedAt.getTime()) <= freshMinutes;
  }
  return false;
}

export type Need = {
  /** Roles that may make this call. Leave out for any team member. */
  roles?: readonly Role[];
  /** 'sensitive': a device check in the last freshMinutes. 'payout': a device check of its own, used once. */
  fresh?: 'sensitive' | 'payout';
  /** Only check that the session is still open; do not count this call as use (the page's background check). */
  quiet?: boolean;
};

/** The gate in front of every admin call. */
export async function requireStaff(db: Db, s: { userId: string; session: { id: string; createdAt: Date } }, need: Need = {}): Promise<Staff> {
  const { member, email } = await memberFor(db, s.userId);
  const step = await deviceStep(db, s.userId, s.session);
  const state = step.state;
  if (!state?.checkedAt)
    throw new ApiError(403, 'device_check_needed', 'Confirm on your device (face, fingerprint or screen lock). A code alone does not open the panel.', {
      hasDevice: step.hasDevice,
      canAddDevice: step.canAddDevice,
      codeFresh: step.codeFresh,
    });
  const limits = await sessionLimits(db);
  const now = Date.now();
  const idle = minutes(now - state.lastSeenAt.getTime()) > limits.idleMinutes;
  const tooLong = minutes(now - state.startedAt.getTime()) > limits.maxHours * 60;
  if (idle || tooLong) {
    await endSession(db, s.session.id);
    throw new ApiError(401, 'session_ended', idle ? 'You were away, so we closed the panel. Sign in again.' : 'The panel closes after a long session. Sign in again.', {
      reason: idle ? 'away' : 'long',
    });
  }
  if (!need.quiet && now - state.lastSeenAt.getTime() > 20000)
    await db.update(adminSession).set({ lastSeenAt: new Date(now) }).where(eq(adminSession.sessionId, s.session.id));
  const role = member.role as Role;
  if (need.roles && !need.roles.includes(role)) throw new ApiError(403, 'not_allowed', 'Your role cannot do this. Ask an owner.');
  if (need.fresh === 'sensitive' && minutes(now - state.checkedAt.getTime()) > limits.freshMinutes)
    throw new ApiError(403, 'fresh_check_needed', 'Confirm on your device again first. This keeps the team safe if a computer is left open.');
  if (need.fresh === 'payout') {
    const recent = minutes(now - state.checkedAt.getTime()) <= PAYOUT_CHECK_MINUTES;
    // Use the check once: only one call can move payoutCheckAt to this check's time.
    const used = recent
      ? await db
          .update(adminSession)
          .set({ payoutCheckAt: state.checkedAt })
          .where(
            and(
              eq(adminSession.sessionId, s.session.id),
              eq(adminSession.checkedAt, state.checkedAt),
              or(isNull(adminSession.payoutCheckAt), ne(adminSession.payoutCheckAt, state.checkedAt)),
            ),
          )
          .returning()
      : [];
    if (!used.length) throw new ApiError(403, 'fresh_check_needed', 'Every payout asks for your device. Confirm and try again.');
  }
  return { userId: s.userId, email, role, member, sessionId: s.session.id, state };
}
