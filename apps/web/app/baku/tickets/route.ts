import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved page as it is, plus one script that connects its booking steps to the API (ADR 0011).
// Concerts and theatre have their own page (ADR 0036): one plain link under the intro, in the page's own link style, not in
// the top menu (coordinator 2027-01-01, as with tours). The design thread should take it into the ticket page's source.
const SAY = 'show the code on your phone at the gate.</p>';
const withEvents = (html: string) =>
  html.replace(SAY, 'show the code on your phone at the gate. <a class="fv-link" href="/baku/events">Concerts and theatre</a> have their own page, with dates and seats.</p>');

export function GET() {
  return htmlResponse(
    withHead(withEvents(readDesign('tickets')), `<link rel="canonical" href="${SITE_URL}/baku/tickets"><script src="/live/me.js"></script><script src="/live/tickets.js" defer></script>`),
  );
}
