import { htmlResponse, LIGHT_SCENE_ON_PHONES, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  return htmlResponse(withHead(readDesign('baku'), `<link rel="canonical" href="${SITE_URL}/baku"><script src="/live/me.js"></script>${LIGHT_SCENE_ON_PHONES}`));
}
