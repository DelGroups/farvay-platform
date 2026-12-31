import { getDb } from '@/server/db';
import { json, publicApi } from '@/server/http';
import { tourOnDay } from '@/server/tours';

// Public: one tour on one day: whether it goes, the group's seats left, the last moment to cancel for free.
// GET /api/v1/tours/khinalig?day=2027-05-15
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicApi(async () => json(await tourOnDay(await getDb(), (await params).id, new URL(request.url).searchParams.get('day'))));
}
