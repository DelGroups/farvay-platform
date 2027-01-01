import { getDb } from '@/server/db';
import { json, publicApi } from '@/server/http';
import { eventSession } from '@/server/event-tickets/service';

// Public: one date of one event with every seat (or area) and whether it is free.
// GET /api/v1/events/the-nutcracker?session=2
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicApi(async () => {
    const s = new URL(request.url).searchParams.get('session');
    return json(await eventSession(await getDb(), (await params).id, s === null ? undefined : Number(s)));
  });
}
