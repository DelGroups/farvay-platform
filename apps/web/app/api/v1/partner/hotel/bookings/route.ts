import { api, json } from '@/server/http';
import { hotelBookingsFor } from '@/server/partner/hotel';
import { partnerOf } from '@/server/partner/service';

// A hotel's bookings on Ride2Room: the ones to answer within 30 minutes, and the confirmed guests.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ bookings: await hotelBookingsFor(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
