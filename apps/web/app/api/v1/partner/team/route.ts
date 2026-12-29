import { api, body, idempotent, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { invite, InviteInput, teamOf } from '@/server/partner/team';

// The company's team: owners and dispatchers see it; only an owner invites.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ team: await teamOf(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}

export async function POST(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, InviteInput);
    return idempotent(ctx, async () => ({ status: 201, body: { member: await invite(ctx.db, p, input) } }));
  });
}
