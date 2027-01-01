import { htmlResponse, readDesign, withHead } from '@/lib/design';

export const dynamic = 'force-static';

// The approved partner panel as it is (ADR 0004), plus two scripts that connect it to the server (ADR 0009).
// Ride2Room's numbers and rules are not in this page: the server sends them after a partner signs in.
// A work panel: not for search engines, not in the sitemap or llms.txt.
const WEEK_SAMPLE = "${S.kind==='room'?'1,284':S.kind==='tick'?'936':'412'} AZN";
const WEEK_LIVE = "${window.PANEL_LIVE?0:S.kind==='room'?'1,284':S.kind==='tick'?'936':'412'} AZN";

export function GET() {
  const res = htmlResponse(
    withHead(
      // The week's sum on Today is a sample; with real data (PANEL_LIVE) it shows 0 until money for the company is counted.
      readDesign('partner').replace(WEEK_SAMPLE, WEEK_LIVE),
      '<meta name="robots" content="noindex, nofollow"><script src="/live/partner-start.js"></script><script src="/live/partner.js" defer></script>',
    ),
  );
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
