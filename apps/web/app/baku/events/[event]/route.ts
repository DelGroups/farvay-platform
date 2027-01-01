import { eventById } from '@/lib/events';

// A plain link to one event (/baku/events/the-nutcracker) that an agent can follow; the page shows it at its step address.
export async function GET(_request: Request, { params }: { params: Promise<{ event: string }> }) {
  const { event } = await params;
  if (!eventById(event))
    return new Response('This event is not on Ride2Room.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  return new Response(null, {
    status: 308,
    headers: { Location: `/baku/events#event-${event}` },
  });
}
