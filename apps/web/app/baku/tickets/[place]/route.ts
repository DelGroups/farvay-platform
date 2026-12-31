import { readDesign } from '@/lib/design';

// The Baku page links to each place as /baku/tickets/<place> (a plain link an agent can follow).
// The ticket page shows a place at its step address, so this sends the visitor there.
// Known places come from the ticket page's own plain-text twin, so the list never goes out of date.

export async function GET(request: Request, { params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const known = new Set([...readDesign('tickets', 'md').matchAll(/#ticket-([a-z0-9-]+)/g)].map((m) => m[1]));
  if (!known.has(place)) return new Response('This place is not on Ride2Room yet.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(null, { status: 308, headers: { Location: `/baku/tickets#ticket-${place}` } });
}
