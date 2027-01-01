import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { wayRequests } from '@/server/way';

// Whole trips the company can price as one way (ADR 0040): two or more open car parts in its work area.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ trips: await wayRequests(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
