import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The approved Home design (W02) has no structured data of its own; the site adds it here.
const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': `${SITE_URL}/#org`, name: 'Ride2Room', url: SITE_URL, slogan: 'Go far. Arrive well.' },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#site`,
      name: 'Ride2Room',
      url: SITE_URL,
      inLanguage: 'en',
      publisher: { '@id': `${SITE_URL}/#org` },
    },
  ],
};

export function GET() {
  const head =
    `<link rel="canonical" href="${SITE_URL}/"><script src="/live/me.js"></script><script src="/live/home.js" defer></script>` +
    `<link rel="alternate" type="text/markdown" href="/index.md" title="This page as plain text">` +
    `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  return htmlResponse(withHead(readDesign('home'), head));
}
