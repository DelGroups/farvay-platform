import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved page as it is, plus one script that connects its booking steps to the API (ADR 0006).
export function GET() {
  const html = withHead(
    readDesign('transfers'),
    `<link rel="canonical" href="${SITE_URL}/baku/transfers"><script src="/live/me.js"></script><script src="/live/transfers.js" defer></script>`,
  );
  return htmlResponse(html);
}
