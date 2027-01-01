import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { anonymous, bearer, emailOTP, haveIBeenPwned } from 'better-auth/plugins';
import { afterDeviceCheck, deviceGate, devicePlugin } from './admin/devices';
import { authBaseURL } from './base-url';
import { getDb, schema } from './db';
import { sendSignInCode } from './email';
import { moveGuestData } from './guests';
import { afterPasswordSet, PASSWORD_MIN, partnerPasswords } from './partner/password';
import { restoreOnSignIn } from './me';
import { appleOn, socialProviders } from './social';

/**
 * Sign-in: an email code (ADR 0005); company people may also keep a password, made only through an emailed code (ADR 0037). The same code also makes a guest account,
 * so a traveller can book without "creating an account" first.
 * `bearer` lets AI agents and apps send the session as `Authorization: Bearer <token>`.
 */
async function build() {
  const db = await getDb();
  return betterAuth({
    appName: 'Ride2Room',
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
    // Passwords only for partner company people (ADR 0037): no sign-up, made or reset only with six numbers by email
    // (the emailOTP plugin), which also confirms the email. partnerPasswords() decides who may have one.
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: ({ user }) => afterPasswordSet(db, user),
    },
    // One traveller, one account: signing in with Google or Apple on the same email joins the email-code account.
    account: { accountLinking: { enabled: true, trustedProviders: ['google', 'apple'] } },
    // Reading who is signed in happens on every page, so it gets a wider limit than codes and sign-ins.
    rateLimit: { enabled: true, window: 60, max: 30, customRules: { '/get-session': { window: 60, max: 300 }, '/sign-in/email': { window: 60, max: 10 }, '/email-otp/request-password-reset': { window: 60, max: 5 }, '/email-otp/reset-password': { window: 60, max: 10 } } },
    session: { expiresIn: 60 * 60 * 24 * 30 },
    // A deleted account comes back when its owner signs in within 30 days; after that, sign-in makes no session for it.
    databaseHooks: {
      session: { create: { before: async (s) => ((await restoreOnSignIn(db, s.userId)) ? { data: s } : false) } },
    },
    // The admin panel's device check (ADR 0010): who may add a device, and what a check changes.
    hooks: { before: deviceGate(db), after: afterDeviceCheck(db) },
    plugins: [
      bearer(),
      partnerPasswords(db, sandboxCodes),
      // A new password that appears in known leaks is refused (only 5 characters of its SHA-1 leave the server).
      ...(process.env.PASSWORD_LEAK_CHECK === '0' ? [] : [haveIBeenPwned({ paths: ['/email-otp/reset-password'] })]),
      devicePlugin(db),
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
        sendVerificationOTP: ({ email, otp, type }) => sendSignInCode(email, otp, type === 'forget-password' ? 'password' : 'sign-in'),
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

type Auth = Awaited<ReturnType<typeof build>>;
const g = globalThis as unknown as { __farvayAuth?: Promise<Auth> };
export function getAuth(): Promise<Auth> {
  g.__farvayAuth ??= build();
  return g.__farvayAuth;
}

/** The signed-in user for this request (cookie or bearer token), or null. */
export async function currentUser(request: Request): Promise<{ id: string; email: string; anonymous: boolean } | null> {
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: request.headers });
  return s ? { id: s.user.id, email: s.user.email, anonymous: Boolean((s.user as { isAnonymous?: boolean | null }).isAnonymous) } : null;
}
