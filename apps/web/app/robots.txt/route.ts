import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Agent-friendly SOP §1: allow AI search and AI agents; training is off until Del decides.
// Until launch the site shows sample prices, so search engines are asked to stay away
// unless ALLOW_INDEXING=1 is set (turn it on at launch, on the real domain).
export function GET() {
  const closed = process.env.ALLOW_INDEXING !== '1';
  const body = closed
    ? 'User-agent: *\nDisallow: /\n'
    : [
        '# Ride2Room: AI search and AI agents are welcome. See /llms.txt',
        'User-agent: *',
        'Content-Signal: search=yes, ai-input=yes, ai-train=no',
        'Allow: /',
        // Work panels for partners and Ride2Room's team are not for search.
        'Disallow: /partner',
        'Disallow: /admin',
        '',
        `Sitemap: ${SITE_URL}/sitemap.xml`,
        '',
      ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
