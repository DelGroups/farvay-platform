import { getDb } from '@/server/db';
import { json, publicApi } from '@/server/http';
import { placeOnDay } from '@/server/tickets/service';

// Public: one place on one day: open or closed, the boat's times and seats left, the last day to cancel for free.
// GET /api/v1/tickets/bay-cruise?day=2027-03-12
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicApi(async () => json(await placeOnDay(await getDb(), (await params).id, new URL(request.url).searchParams.get('day'))));
}
