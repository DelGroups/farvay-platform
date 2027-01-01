import { api, json } from '@/server/http';
import { referOf } from '@/server/partner/refer';
import { partnerOf } from '@/server/partner/service';

// The company's invite link and the companies that came with it (ADR 0046): owners only, their own company only.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await referOf(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
