import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// RFC 9727 API catalog: tells agents where the API description lives.
export function GET() {
  const body = {
    linkset: [
      {
        anchor: `${SITE_URL}/api/v1`,
        'service-desc': [{ href: `${SITE_URL}/openapi.json`, type: 'application/vnd.oai.openapi+json' }],
        'service-doc': [{ href: `${SITE_URL}/llms.txt`, type: 'text/plain' }],
      },
    ],
  };
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/linkset+json' },
  });
}
