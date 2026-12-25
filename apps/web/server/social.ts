import { SignJWT, importPKCS8 } from 'jose';

/**
 * Sign in with Google and with Apple (Better Auth social providers).
 * Each one is on only when its keys are set in the host's settings (never in the repository):
 *   Google: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *   Apple:  APPLE_CLIENT_ID (the Services ID), APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 key text)
 * Return addresses to register with them: <site>/api/auth/callback/google and <site>/api/auth/callback/apple.
 */
const env = (k: string) => process.env[k]?.trim() || undefined;

export const googleOn = () => Boolean(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET'));
export const appleOn = () => Boolean(env('APPLE_CLIENT_ID') && env('APPLE_TEAM_ID') && env('APPLE_KEY_ID') && env('APPLE_PRIVATE_KEY'));

/** Apple wants a short-lived token signed with the .p8 key instead of a fixed secret (at most 6 months). */
async function appleClientSecret(): Promise<string> {
  const key = await importPKCS8(env('APPLE_PRIVATE_KEY')!.replace(/\\n/g, '\n'), 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: env('APPLE_KEY_ID')! })
    .setIssuer(env('APPLE_TEAM_ID')!)
    .setSubject(env('APPLE_CLIENT_ID')!)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(key);
}

export async function socialProviders() {
  return {
    ...(googleOn()
      ? { google: { clientId: env('GOOGLE_CLIENT_ID')!, clientSecret: env('GOOGLE_CLIENT_SECRET')!, prompt: 'select_account' as const } }
      : {}),
    ...(appleOn() ? { apple: { clientId: env('APPLE_CLIENT_ID')!, clientSecret: await appleClientSecret() } } : {}),
  };
}
