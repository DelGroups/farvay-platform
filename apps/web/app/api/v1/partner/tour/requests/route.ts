import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { tourRequestsFor } from '@/server/partner/tour';

// A tour company's open private tour requests, each with its own offer if it sent one (ADR 0030).
export function GET(request: Request) {
  return api(request, async (ctx) => json(await tourRequestsFor(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
