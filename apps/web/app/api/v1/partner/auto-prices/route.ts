import { api, body, json } from '@/server/http';
import { AutoInput, getAutoRules, saveAutoRules } from '@/server/partner/auto';
import { partnerOf } from '@/server/partner/service';

// The company's automatic price rules (owner and office staff of a transfer company). ADR 0012.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ rules: await getAutoRules(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}

export function PUT(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    return json({ rules: await saveAutoRules(ctx.db, p, await body(request, AutoInput)) });
  });
}
