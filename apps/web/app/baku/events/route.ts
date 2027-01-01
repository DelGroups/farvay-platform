import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { eventPageForToday } from '@/lib/event-page';
import { SITE_URL } from '@/lib/site';

// Drawn on each visit: the sample programme's dates are counted from today in Baku (ADR 0036).
export const dynamic = 'force-dynamic';

// The approved event ticket page as it is (ADR 0004), plus one script that connects its steps to the API (ADR 0036).
export function GET() {
  const html = eventPageForToday(readDesign('events'), new Date()).replaceAll('href="https://ride2room.com/trip-planner"', 'href="/plan"');
  return htmlResponse(
    withHead(html, `<link rel="canonical" href="${SITE_URL}/baku/events"><script src="/live/me.js"></script><script src="/live/events.js" defer></script>`),
  );
}
