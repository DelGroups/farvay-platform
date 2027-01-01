import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';
import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { communityPage } from '@/server/community/page';

// Made for whoever asks: real posts, stories and profiles in the approved design (ADR 0041). Never cached: it depends
// on who is signed in (their likes, follows, own profile, followers-only posts).
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const db = await getDb();
  const u = await currentUser(request);
  const html = await communityPage(db, readDesign('community'), u ? { id: u.id, anonymous: u.anonymous } : null, SITE_URL);
  const res = htmlResponse(
    withHead(html, `<link rel="canonical" href="${SITE_URL}/community"><link rel="alternate" type="text/markdown" href="/community.md"><script src="/live/me.js"></script><script src="/live/community.js" defer></script>`),
  );
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
}
