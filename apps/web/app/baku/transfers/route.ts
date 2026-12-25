import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  return htmlResponse(withHead(readDesign('transfers'), `<link rel="canonical" href="${SITE_URL}/baku/transfers">`));
}
