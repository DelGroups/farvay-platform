import { notFound } from 'next/navigation';
import { liveCities } from '@/lib/destinations';
import { CITY_PAGE, cityFromSlug } from '@/lib/pages/services';

export const dynamic = 'force-static';
export const dynamicParams = false;

// /{city} and its text twin /{city}.md, for every live city (ADR 0053).
export function generateStaticParams() {
  return liveCities()
    .filter(CITY_PAGE.has)
    .flatMap((c) => [{ city: c.id }, { city: `${c.id}.md` }]);
}

export async function GET(_request: Request, { params }: { params: Promise<{ city: string }> }) {
  const found = cityFromSlug((await params).city);
  if (!found) notFound();
  return found.md ? CITY_PAGE.md(found.city) : CITY_PAGE.html(found.city);
}
