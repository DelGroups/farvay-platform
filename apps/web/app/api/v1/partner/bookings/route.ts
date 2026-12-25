import { api, json } from '@/server/http';
import { myBookings, partnerOf } from '@/server/partner/service';

// Bookings this company won. The traveller's name and phone show once the booking is paid.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ bookings: await myBookings(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
