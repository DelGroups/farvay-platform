import { api, json } from '@/server/http';
import { bookingView, getBooking } from '@/server/transfers/service';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const b = await getBooking(ctx.db, ctx.user.id, (await params).id);
    return json({ booking: bookingView(b.booking), offer: b.offer, request: b.request, ride: b.ride });
  });
}
