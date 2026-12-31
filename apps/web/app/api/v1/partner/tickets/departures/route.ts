import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { departuresFor } from '@/server/partner/tickets';

// A ticket seller's next ten days: paid guests, orders, money and seats left at each time.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await departuresFor(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
