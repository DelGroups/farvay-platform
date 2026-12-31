import { api, json } from '@/server/http';
import { getTrip } from '@/server/trips';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json({ trip: await getTrip(ctx.db, ctx.user.id, (await params).id) }));
}
