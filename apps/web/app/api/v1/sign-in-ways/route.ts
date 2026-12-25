import { json, publicApi } from '@/server/http';
import { appleOn, googleOn } from '@/server/social';

export const dynamic = 'force-dynamic';

// Which ways to sign in this server offers right now (Google and Apple only once their keys are set). No sign-in needed.
export function GET() {
  return publicApi(async () => json({ emailCode: true, google: googleOn(), apple: appleOn(), passkey: false }));
}
