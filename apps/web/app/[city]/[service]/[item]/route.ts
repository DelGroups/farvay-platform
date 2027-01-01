import { cityFromSlug, serviceFromSlug } from '@/lib/pages/services';

// A plain link to one item (/{city}/tickets/<place>, /{city}/events/<event>) that an agent can follow; the page shows it
// at its step address, so this sends the visitor there.
export async function GET(_request: Request, { params }: { params: Promise<{ city: string; service: string; item: string }> }) {
  const { city: c, service: s, item } = await params;
  const city = cityFromSlug(c);
  const found = city && !city.md ? serviceFromSlug(city.city, s) : undefined;
  const to = found && !found.md && found.page.item ? found.page.item(city!.city, item) : null;
  if (!to) return new Response('This is not on Ride2Room.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  // The known items change only with a new build, so the redirect may be kept for an hour.
  return new Response(null, { status: 308, headers: { Location: to, 'Cache-Control': 'public, max-age=3600' } });
}
