import { api, json } from '@/server/http';
import { partnerMe, partnerOf } from '@/server/partner/service';

// The partner panel: which company, which role, and Ride2Room's rules for it (from the database, signed-in partners only).
export function GET(request: Request) {
  return api(request, async (ctx) => json(await partnerMe(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
