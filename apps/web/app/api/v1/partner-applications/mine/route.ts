import { api, json } from '@/server/http';
import { myWaitingApplications } from '@/server/partner/service';

// Partner applications sent with the signed-in email that still wait for the owner's own "yes, that was me".
export function GET(request: Request) {
  return api(request, async (ctx) => json(await myWaitingApplications(ctx.db, ctx.user)));
}
