import { api, json } from '@/server/http';
import { openRequests, partnerOf } from '@/server/partner/service';

// Open ride requests a transfer company can price. No traveller names or contacts.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ requests: await openRequests(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
