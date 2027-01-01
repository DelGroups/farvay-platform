import { COUNTRIES, liveCities } from '@/lib/destinations';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Public, read-only (ADR 0052): the countries and cities Ride2Room serves, the one list the site, the apps and AI agents
// read instead of knowing any city by name. Only live cities are listed.
export function GET() {
  const cities = liveCities().map((c) => ({
    id: c.id,
    name: c.name,
    country: c.country,
    zone: c.zone,
    currency: COUNTRIES.find((k) => k.id === c.country)?.currency,
    centre: c.centre,
    airports: c.airports,
    services: c.services.map((s) => ({ id: s, url: `${SITE_URL}/${c.id}/${s}` })),
    url: `${SITE_URL}/${c.id}`,
  }));
  const countries = COUNTRIES.filter((k) => cities.some((c) => c.country === k.id));
  return Response.json({ countries, cities }, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
