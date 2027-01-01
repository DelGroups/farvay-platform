import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Sign in, sign up, the account, trips, help, partners and legal pages: the approved page as it is (ADR 0004),
// plus two scripts that connect it to the server (ADR 0006). The first must run before the page starts.
// Privacy: drivers' place at work (ADR 0047), the coordinator's plain wording; Del can change it.
const PLACE = '<h2 class="h3">Your place on the map</h2><p>We use it only on the day of a ride, and only if you allow it.</p>';
const DRIVERS =
  '<h2 class="h3">If you drive for a company</h2><p>While you switch on “At work” in the app, your company sees where you are. It stops when you switch it off, and we delete the place within an hour.</p>';

export function GET() {
  return htmlResponse(
    withHead(
      readDesign('account').replace(PLACE, PLACE + DRIVERS),
      `<link rel="canonical" href="${SITE_URL}/account"><script src="/live/me.js"></script><script src="/live/account-start.js"></script><script src="/live/account.js" defer></script>`,
    ),
  );
}
