import { notFound } from 'next/navigation';
import { cityFromSlug, cityServicePages, serviceFromSlug } from '@/lib/pages/services';

export const dynamic = 'force-static';
export const dynamicParams = false;

// /{city}/{service} and its text twin /{city}/{service}.md, for every service a live city has (ADR 0053).
export function generateStaticParams() {
  return cityServicePages().flatMap(({ city, service }) => [
    { city: city.id, service },
    { city: city.id, service: `${service}.md` },
  ]);
}

export async function GET(_request: Request, { params }: { params: Promise<{ city: string; service: string }> }) {
  const { city: c, service: s } = await params;
  const city = cityFromSlug(c);
  const found = city && !city.md ? serviceFromSlug(city.city, s) : undefined;
  if (!found) notFound();
  return found.md ? found.page.md(city!.city) : found.page.html(city!.city);
}
