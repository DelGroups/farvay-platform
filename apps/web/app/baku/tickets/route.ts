import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved page as it is, plus one script that connects its booking steps to the API (ADR 0011).
export function GET() {
  return htmlResponse(
    withHead(readDesign('tickets'), `<link rel="canonical" href="${SITE_URL}/baku/tickets"><script src="/live/me.js"></script><script src="/live/tickets.js" defer></script>`),
  );
}
