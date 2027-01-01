import { api, body, json } from '@/server/http';
import { getPriceRules, RulesInput, savePriceRules } from '@/server/partner/rules';
import { partnerOf } from '@/server/partner/service';

// The company's price rules and days off (owner and office staff of a transfer company). ADR 0034.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await getPriceRules(ctx.db, await partnerOf(ctx.db, ctx.user))));
}

export function PUT(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    return json(await savePriceRules(ctx.db, p, await body(request, RulesInput)));
  });
}
