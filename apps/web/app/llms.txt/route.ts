import { PAGES, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  const body = `# Farvay

> Farvay books private transfers, hotels and tickets in Baku, Azerbaijan, with local companies. Prices are in AZN, shown without an account. All prices and companies are samples until launch.

Every page also exists as plain text: add .md to its address, or send \`Accept: text/markdown\`.

## Pages

${PAGES.map((p) => `- [${p.title}](${SITE_URL}${p.markdown}): ${p.summary}`).join('\n')}

## API

- [OpenAPI description](${SITE_URL}/openapi.json): the same API the site uses
- Book a transfer: sign in with an email code, POST /api/v1/transfers/requests, read offers, hold one (15 minutes), then POST /api/v1/bookings/{id}/payment gives continueUrl, the payment page for the traveller. Details in the OpenAPI description.
- [Fixed transfer prices](${SITE_URL}/api/v1/transfers/prices?from=gyd&to=city-centre): JSON, every car class
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
