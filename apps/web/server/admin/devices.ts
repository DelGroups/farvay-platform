import { passkey } from '@better-auth/passkey';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db';
import { adminSession, passkey as passkeyTable, session, staffMember } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import { deviceStep, memberFor, requireStaff, sessionLimits } from './access';

/**
 * The device check of the admin panel (ADR 0010), on the Better Auth passkey plugin (no hand-made cryptography).
 * Passkeys here are only for the Ride2Room team: a passkey never signs anyone in on its own; it turns a recent
 * email-code session into an admin session, or renews the check of one.
 */

type Sess = { session: { id: string; createdAt: Date; userId: string }; user: { id: string } };
type HookCtx = {
  headers?: Headers;
  getSignedCookie: (name: string, secret: string) => Promise<string | null | false>;
  context: { secret: string; authCookies: { sessionToken: { name: string } }; newSession?: { session: { id: string; userId: string } } | null };
};

/**
 * The session this request came with, read from its signed cookie straight from the database. No nested Better Auth
 * call: those share the request's cookie state and could undo the new session cookie.
 */
async function sessionOf(db: Db, c: unknown): Promise<Sess | null> {
  const ctx = c as HookCtx;
  const token = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
  if (!token) return null;
  const [s] = await db.select().from(session).where(eq(session.token, token));
  if (!s || s.expiresAt.getTime() < Date.now()) return null;
  return { session: s, user: { id: s.userId } };
}

const deny = (message: string, code: string) => new APIError('FORBIDDEN', { message, code });

async function asStaff<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError) throw deny(e.message, e.code);
    throw e;
  }
}

export function devicePlugin(db: Db) {
  return passkey({
    rpName: 'Ride2Room',
    // The device must check the person (face, fingerprint or screen lock), not only be present.
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    registration: {
      afterVerification: async ({ ctx }) => {
        const cur = await sessionOf(db, ctx);
        if (!cur) throw deny('Sign in with your email code first.', 'sign_in_required');
        const now = new Date();
        const [old] = await db.select().from(adminSession).where(eq(adminSession.sessionId, cur.session.id));
        // Adding a device checks the person too: this session is now an admin session.
        await db
          .insert(adminSession)
          .values({ sessionId: cur.session.id, userId: cur.user.id, startedAt: old?.startedAt ?? now, checkedAt: now, lastSeenAt: now })
          .onConflictDoUpdate({ target: adminSession.sessionId, set: { checkedAt: now, lastSeenAt: now, recoveredAt: null } });
        const [m] = await db
          .update(staffMember)
          .set({ mayEnrol: false })
          .where(and(eq(staffMember.userId, cur.user.id), isNull(staffMember.removedAt)))
          .returning({ id: staffMember.id });
        await record(db, 'staff_member', m?.id ?? cur.user.id, 'device.added', cur.user.id);
      },
    },
    authentication: {
      afterVerification: async ({ ctx, clientData }) => {
        const [pk] = await db.select().from(passkeyTable).where(eq(passkeyTable.credentialID, clientData.id));
        if (!pk) throw deny('This device is not known.', 'device_unknown');
        await asStaff(() => memberFor(db, pk.userId));
        const cur = await sessionOf(db, ctx);
        if (!cur || cur.user.id !== pk.userId) throw deny('Sign in with your email code first. A device alone does not open the panel.', 'sign_in_required');
        const step = await deviceStep(db, pk.userId, cur.session);
        if (step.state?.checkedAt) {
          const { idleMinutes } = await sessionLimits(db);
          if ((Date.now() - step.state.lastSeenAt.getTime()) / 60000 > idleMinutes) throw deny('You were away. Sign in again.', 'session_ended');
        } else if (!step.codeFresh) throw deny('The email code is too old. Sign in again.', 'code_too_old');
      },
    },
  });
}

/** Adding a device is checked before the plugin runs. */
const MANAGE = new Set(['/passkey/list-user-passkeys', '/passkey/delete-passkey', '/passkey/update-passkey']);

export function deviceGate(db: Db) {
  return createAuthMiddleware(async (ctx) => {
    // Listing, renaming or deleting devices needs a team member whose device was checked just now: otherwise an email
    // code alone could delete the devices and enrol a new one.
    if (MANAGE.has(ctx.path)) {
      const cur = await sessionOf(db, ctx);
      if (!cur) throw new APIError('UNAUTHORIZED', { message: 'Sign in with your email code first.', code: 'sign_in_required' });
      await asStaff(() => requireStaff(db, { userId: cur.user.id, session: cur.session }, { fresh: 'sensitive' }));
      return;
    }
    if (ctx.path !== '/passkey/generate-register-options' && ctx.path !== '/passkey/verify-registration') return;
    const cur = await sessionOf(db, ctx);
    if (!cur) throw new APIError('UNAUTHORIZED', { message: 'Sign in with your email code first.', code: 'sign_in_required' });
    await asStaff(() => memberFor(db, cur.user.id));
    const step = await deviceStep(db, cur.user.id, cur.session);
    if (!step.canAddDevice)
      throw deny('A new device needs a backup code, an owner, or a fresh check on a device you already have.', 'device_add_not_allowed');
  });
}

/** After a device check: the new session carries the admin state; the session it came from ends. */
export function afterDeviceCheck(db: Db) {
  return createAuthMiddleware(async (ctx) => {
    if (ctx.path !== '/passkey/verify-authentication') return;
    const fresh = (ctx as unknown as HookCtx).context.newSession;
    if (!fresh) return;
    const old = await sessionOf(db, ctx);
    const [oldState] = old ? await db.select().from(adminSession).where(eq(adminSession.sessionId, old.session.id)) : [];
    const now = new Date();
    await db.insert(adminSession).values({
      sessionId: fresh.session.id,
      userId: fresh.session.userId,
      startedAt: oldState?.startedAt ?? now,
      checkedAt: now,
      lastSeenAt: now,
    });
    // The session it came from loses its admin state now and ends within a minute. It is not deleted at once: other
    // sign-in hooks of this same request still read it, and a missing session would make them clear the new cookie.
    if (old && old.session.id !== fresh.session.id) {
      await db.delete(adminSession).where(eq(adminSession.sessionId, old.session.id));
      await db
        .update(session)
        .set({ expiresAt: new Date(Date.now() + 60000) })
        .where(eq(session.id, old.session.id));
    }
  });
}
