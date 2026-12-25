import { api, json } from '@/server/http';
import { myOffers, partnerOf } from '@/server/partner/service';

export function GET(request: Request) {
  return api(request, async (ctx) => json({ offers: await myOffers(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
