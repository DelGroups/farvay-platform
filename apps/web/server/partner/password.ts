import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { isPasswordCompromised } from 'better-auth/plugins';
import { and, count, eq, gt, isNull, lt } from 'drizzle-orm';
import type { Db } from '../db';
import { partnerMember, provider, session, signInTry, staffMember } from '../db/schema';
import { sendNotice } from '../email';

/**
 * Passwords for company people only (ADR 0037, changes ADR 0005 for the partner panel).
 *
 * - Only an active member of a partner company has one; the admin team never does (its way in stays email code + device).
 *   Travellers keep the email code, Google and Apple.
 * - There is no sign-up with a password. A password is made or changed only through six numbers sent to the email
 *   (/email-otp/request-password-reset, then /email-otp/reset-password), so a password is never tied to an email whose
 *   owner did not prove it; Better Auth marks the email confirmed in that same step.
 * - Every answer is the same whether or not the email belongs to a company, and wrong tries on one email are counted
 *   whatever address they come from.
 */
export const PASSWORD_MIN = 12;
export const WRONG_MAX = 8; // wrong passwords on one email ...
export const WRONG_WINDOW_MIN = 15; // ... within this many minutes, then the password waits (the email code still works)
export const RESET_MAX = 5; // reset numbers asked for one email ...
export const RESET_WINDOW_MIN = 60; // ... within an hour

const PATHS = new Set([
  '/sign-in/email',
  '/email-otp/request-password-reset',
  '/email-otp/reset-password',
  // Better Auth's other ways to a password are closed: changing it while signed in (the panel has no such screen; the
  // numbers by email do it), the link reset, the old code route and open sign-up.
  '/change-password',
  '/request-password-reset',
  '/reset-password',
  '/forget-password/email-otp',
  '/sign-up/email',
  // Would let anyone holding a member's session guess the password without the per-email count.
  '/verify-password',
  '/reset-password/:token',
  '/send-verification-email',
]);
const CLOSED = new Set(['/change-password', '/request-password-reset', '/reset-password', '/forget-password/email-otp', '/sign-up/email', '/verify-password', '/reset-password/:token', '/send-verification-email']);

const wrong = () => new APIError('UNAUTHORIZED', { message: 'That email and password don’t match.', code: 'INVALID_EMAIL_OR_PASSWORD' });
const waitNow = () => new APIError('TOO_MANY_REQUESTS', { message: 'Too many tries with this email. Wait 15 minutes, or sign in with a code by email.', code: 'too_many_tries' });
const emailOf = (body: unknown) => {
  const e = body && typeof body === 'object' && 'email' in body ? (body as { email: unknown }).email : '';
  return typeof e === 'string' ? e.trim().toLowerCase() : '';
};

/**
 * An active member of a partner company, and not on the admin team. On a test server that accepts the sample code
 * (sampleOnly), only members of sample companies: the sample code must never set a real company's password.
 */
export async function mayHavePassword(db: Db, email: string, sampleOnly = false): Promise<boolean> {
  if (!email) return false;
  const [staff] = await db.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.email, email)).limit(1);
  if (staff) return false;
  const rows = await db
    .select({ sample: provider.sample })
    .from(partnerMember)
    .innerJoin(provider, eq(provider.id, partnerMember.providerId))
    .where(and(eq(partnerMember.email, email), isNull(partnerMember.removedAt)));
  return rows.some((r) => !sampleOnly || r.sample);
}

async function tries(db: Db, email: string, kind: string, minutes: number) {
  const [r] = await db
    .select({ n: count() })
    .from(signInTry)
    .where(and(eq(signInTry.email, email), eq(signInTry.kind, kind), gt(signInTry.at, new Date(Date.now() - minutes * 60e3))));
  return r?.n ?? 0;
}

async function note(db: Db, email: string, kind: string) {
  await db.insert(signInTry).values({ id: crypto.randomUUID(), email, kind });
  await db.delete(signInTry).where(lt(signInTry.at, new Date(Date.now() - 864e5)));
}

/**
 * A new password found in known leaks is refused (only 5 characters of its SHA-1 leave the server). If the leak service
 * does not answer, the password is accepted and the miss is logged: an outage elsewhere must not block resets, and the
 * 12-character minimum still holds. PASSWORD_LEAK_CHECK=0 skips it (tests only).
 */
async function refuseLeaked(body: unknown) {
  if (process.env.PASSWORD_LEAK_CHECK === '0') return;
  const pw = body && typeof body === 'object' && 'password' in body ? (body as { password: unknown }).password : '';
  if (typeof pw !== 'string' || !pw) return;
  let leaked = false;
  try {
    leaked = await isPasswordCompromised(pw);
  } catch {
    console.warn('[auth] leaked-password check did not answer; the new password was accepted without it');
  }
  if (leaked) throw new APIError('BAD_REQUEST', { message: 'This password is in a list of leaked passwords. Choose another one.', code: 'PASSWORD_COMPROMISED' });
}

type Ctx = {
  path: string;
  body: unknown;
  json: (v: unknown) => unknown;
  context: {
    newSession?: unknown;
    returned?: unknown;
    password: { hash: (p: string) => Promise<string> };
    internalAdapter: {
      findUserByEmail: (e: string) => Promise<unknown>;
      createUser: (u: { email: string; name: string; emailVerified: boolean }) => Promise<unknown>;
    };
  };
};

export function partnerPasswords(db: Db, sampleOnly: () => boolean): BetterAuthPlugin {
  const may = (email: string) => mayHavePassword(db, email, sampleOnly());
  return {
    id: 'partner-passwords',
    hooks: {
      before: [
        {
          matcher: (ctx) => PATHS.has(ctx.path ?? '') || (ctx.path ?? '').startsWith('/reset-password/'),
          handler: createAuthMiddleware(async (raw) => {
            const ctx = raw as unknown as Ctx;
            if (CLOSED.has(ctx.path) || ctx.path.startsWith('/reset-password/')) throw new APIError('NOT_FOUND', { message: 'Not found', code: 'not_found' });
            const email = emailOf(ctx.body);
            if (ctx.path === '/sign-in/email') {
              if ((await tries(db, email, 'wrong_password', WRONG_WINDOW_MIN)) >= WRONG_MAX) throw waitNow();
              if (!(await may(email))) {
                if (email) await note(db, email, 'wrong_password');
                // As slow as a real password check, so the answer time does not tell which emails have a company.
                await ctx.context.password.hash('not-a-real-password-check');
                throw wrong();
              }
              return;
            }
            if (ctx.path === '/email-otp/request-password-reset') {
              // Same answer for everyone; numbers go only to a company member, a few times an hour.
              if (!(await may(email)) || (await tries(db, email, 'reset_asked', RESET_WINDOW_MIN)) >= RESET_MAX) return ctx.json({ success: true });
              await note(db, email, 'reset_asked');
              // Someone invited to a company who never signed in has no account yet: make it, unconfirmed, so the
              // numbers can be sent. The email counts as confirmed only once those numbers come back.
              if (!(await ctx.context.internalAdapter.findUserByEmail(email)))
                await ctx.context.internalAdapter.createUser({ email, name: email.split('@')[0] ?? '', emailVerified: false });
              return;
            }
            if (ctx.path === '/email-otp/reset-password') {
              if (!(await may(email))) throw new APIError('BAD_REQUEST', { message: 'Those numbers are not right.', code: 'INVALID_OTP' });
              await refuseLeaked(ctx.body);
            }
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === '/sign-in/email',
          handler: createAuthMiddleware(async (raw) => {
            const ctx = raw as unknown as Ctx;
            if (ctx.context.newSession) return;
            const email = emailOf(ctx.body);
            // Ineligible emails were counted before; count the wrong passwords of real members here.
            if (email && (await may(email))) await note(db, email, 'wrong_password');
          }),
        },
      ],
    },
  };
}

/** After a new password: every session of that person ends, and their inbox hears about it. */
export async function afterPasswordSet(db: Db, user: { id: string; email: string }) {
  await db.delete(session).where(eq(session.userId, user.id));
  await db.delete(signInTry).where(eq(signInTry.email, user.email.toLowerCase()));
  await sendNotice(
    user.email,
    'Your Ride2Room password was changed',
    'The password for your company account on Ride2Room was just set or changed, and every device was signed out. ' +
      'If this was not you, choose a new password now with "Forgot password?" on the sign-in page, and tell your company owner.',
  );
}
