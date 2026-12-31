import { htmlResponse, readDesign, withHead } from '@/lib/design';

export const dynamic = 'force-static';

// The approved admin panel as it is (ADR 0004), plus scripts that connect it to the server (ADR 0010).
// Who may see what is decided on the server for every call; this page holds no Ride2Room numbers or rules.
// A work panel: not for search engines, not in the sitemap or llms.txt.
export function GET() {
  const res = htmlResponse(
    withHead(
      readDesign('admin'),
      '<meta name="robots" content="noindex, nofollow"><script src="/live/admin-start.js"></script><script src="/live/webauthn.js" defer></script><script src="/live/admin.js" defer></script>',
    ),
  );
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
