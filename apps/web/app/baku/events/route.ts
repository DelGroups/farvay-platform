import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved event ticket page as it is (ADR 0004), plus one script that connects its steps to the API (ADR 0035).
export function GET() {
  const html = readDesign('events').replaceAll('href="https://ride2room.com/trip-planner"', 'href="/plan"');
  return htmlResponse(
    withHead(html, `<link rel="canonical" href="${SITE_URL}/baku/events"><script src="/live/me.js"></script><script src="/live/events.js" defer></script>`),
  );
}
