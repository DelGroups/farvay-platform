import { api, json } from '@/server/http';
import { getTourBooking } from '@/server/tours';

// The booking with, for a private tour, the companies' offers.
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await getTourBooking(ctx.db, ctx.user.id, (await params).id)));
}
