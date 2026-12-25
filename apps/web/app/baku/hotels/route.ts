import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved page as it is, plus one script that connects its booking steps to the API (ADR 0006).
export function GET() {
  return htmlResponse(
    withHead(readDesign('hotels'), `<link rel="canonical" href="${SITE_URL}/baku/hotels"><script src="/live/me.js"></script><script src="/live/hotels.js" defer></script>`),
  );
}
