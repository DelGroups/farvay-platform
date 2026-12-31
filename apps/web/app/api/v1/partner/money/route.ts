import { api, json } from '@/server/http';
import { moneyOf } from '@/server/partner/money';
import { partnerOf } from '@/server/partner/service';

// The company's money page: owners only; nobody sees another company's money.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await moneyOf(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
