import { api, json } from '@/server/http';
import { bookingView, listBookings } from '@/server/transfers/service';

export function GET(request: Request) {
  return api(request, async (ctx) => json({ bookings: (await listBookings(ctx.db, ctx.user.id)).map(bookingView) }));
}
