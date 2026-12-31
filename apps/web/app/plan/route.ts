import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved trip planner as it is, plus one script that sends its "Get offers for all" as real requests (ADR 0026).
export function GET() {
  return htmlResponse(
    withHead(readDesign('planner'), `<link rel="canonical" href="${SITE_URL}/plan"><script src="/live/me.js"></script><script src="/live/planner.js" defer></script>`),
  );
}
