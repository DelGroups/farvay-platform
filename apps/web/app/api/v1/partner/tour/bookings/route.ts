import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { tourBookingsFor } from '@/server/partner/tour';

// The tours a company won and the traveller paid, with the full name and pick-up place for the day (ADR 0030).
export function GET(request: Request) {
  return api(request, async (ctx) => json(await tourBookingsFor(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
