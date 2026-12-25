import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Sign in, sign up, the account, trips, help, partners and legal pages: the approved page as it is (ADR 0004),
// plus two scripts that connect it to the server (ADR 0006). The first must run before the page starts.
export function GET() {
  return htmlResponse(
    withHead(
      readDesign('account'),
      `<link rel="canonical" href="${SITE_URL}/account"><script src="/live/me.js"></script><script src="/live/account-start.js"></script><script src="/live/account.js" defer></script>`,
    ),
  );
}
