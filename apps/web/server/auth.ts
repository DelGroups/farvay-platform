import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { anonymous, bearer, emailOTP } from 'better-auth/plugins';
import { afterDeviceCheck, deviceGate, devicePlugin } from './admin/devices';
import { authBaseURL } from './base-url';
import { getDb, schema } from './db';
import { sendSignInCode } from './email';
import { moveGuestData } from './guests';
import { restoreOnSignIn } from './me';
import { appleOn, socialProviders } from './social';

/**
 * Sign-in: an email code, no password (ADR 0005). The same code also makes a guest account,
 * so a traveller can book without "creating an account" first.
 * `bearer` lets AI agents and apps send the session as `Authorization: Bearer <token>`.
 */
async function build() {
  const db = await getDb();
  return betterAuth({
    appName: 'Farvay',
    baseURL: authBaseURL(),
    // Vercel names its own addresses (production, branch, this deployment) in standard variables; elsewhere these are empty.
    trustedOrigins: [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL]
      .filter((h): h is string => Boolean(h))
      .map((h) => `https://${h}`)
      // Apple sends the traveller back with a form post from its own address.
      .concat(appleOn() ? ['https://appleid.apple.com'] : []),
    secret: process.env.BETTER_AUTH_SECRET ?? (process.env.NODE_ENV === 'production' ? undefined : 'local-development-only-secret-0123456789'),
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, passkey: schema.passkey },
    }),
    socialProviders: await socialProviders(),
    // One traveller, one account: signing in with Google or Apple on the same email joins the email-code account.
    account: { accountLinking: { enabled: true, trustedProviders: ['google', 'apple'] } },
    // Reading who is signed in happens on every page, so it gets a wider limit than codes and sign-ins.
    rateLimit: { enabled: true, window: 60, max: 30, customRules: { '/get-session': { window: 60, max: 300 } } },
    session: { expiresIn: 60 * 60 * 24 * 30 },
    // A deleted account comes back when its owner signs in within 30 days; after that, sign-in makes no session for it.
    databaseHooks: {
      session: { create: { before: async (s) => ((await restoreOnSignIn(db, s.userId)) ? { data: s } : false) } },
    },
    // The admin panel's device check (ADR 0010): who may add a device, and what a check changes.
    hooks: { before: deviceGate(db, sessionFor), after: afterDeviceCheck(db, sessionFor) },
    plugins: [
      bearer(),
      devicePlugin(db, sessionFor),
      // Guest path to payment (agent-friendly SOP): book without an email code; sign in later and it all joins the account.
      anonymous({
        emailDomainName: 'guest.farvay.invalid',
        generateName: () => 'Guest',
        onLinkAccount: ({ anonymousUser, newUser }) => moveGuestData(db, anonymousUser.user.id, newUser.user.id),
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        sendVerificationOTP: ({ email, otp }) => sendSignInCode(email, otp),
        generateOTP: () => (sandboxCodes() ? SANDBOX_CODE : undefined),
      }),
    ],
  });
}

export const SANDBOX_CODE = '123456';

/** Test deployments without an email service accept the sample code 123456 (as the design shows). Never in a real launch. */
export function sandboxCodes(): boolean {
  return process.env.SANDBOX_CODES === '1' || (process.env.NODE_ENV !== 'production' && !process.env.EMAIL_API_KEY);
}

/** The session a request carries (cookie or bearer), read without side effects on the request itself. */
async function sessionFor(headers: Headers): Promise<{ session: { id: string; createdAt: Date; userId: string }; user: { id: string } } | null> {
  const auth = (await g.__farvayAuth) as { api: { getSession: (a: unknown) => Promise<unknown> } } | undefined;
  if (!auth) return null;
  return (await auth.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } })) as Awaited<ReturnType<typeof sessionFor>>;
}

type Auth = Awaited<ReturnType<typeof build>>;
const g = globalThis as unknown as { __farvayAuth?: Promise<Auth> };
export function getAuth(): Promise<Auth> {
  g.__farvayAuth ??= build();
  return g.__farvayAuth;
}

/** The signed-in user for this request (cookie or bearer token), or null. */
export async function currentUser(request: Request): Promise<{ id: string; email: string } | null> {
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: request.headers });
  return s ? { id: s.user.id, email: s.user.email } : null;
}
