/**
 * The address sign-in links come back to (Google and Apple only accept the one registered with them).
 * Set BETTER_AUTH_URL on a server. On Vercel: production uses the project's public address, never the address of one
 * deployment; a preview uses its branch address.
 */
export function authBaseURL(env: Record<string, string | undefined> = process.env): string | undefined {
  if (env.BETTER_AUTH_URL) return env.BETTER_AUTH_URL;
  if (env.SITE_URL) return env.SITE_URL;
  const host = env.VERCEL_ENV === 'production' ? env.VERCEL_PROJECT_PRODUCTION_URL : (env.VERCEL_BRANCH_URL ?? env.VERCEL_URL);
  return host ? `https://${host}` : undefined;
}
