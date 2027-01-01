import { htmlResponse, readDesign, TOUR_QUERY, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved tour pages as they are, plus one script that sends their bookings and requests to the API (ADR 0027).
export function GET() {
  return htmlResponse(
    withHead(readDesign('tours'), `<link rel="canonical" href="${SITE_URL}/baku/tours">${TOUR_QUERY}<script src="/live/me.js"></script><script src="/live/tours.js" defer></script>`),
  );
}
