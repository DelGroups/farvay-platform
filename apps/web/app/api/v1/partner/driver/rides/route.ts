import { api, json } from '@/server/http';
import { driverRides } from '@/server/partner/driver';
import { partnerOf } from '@/server/partner/service';

// A driver's own sign-in: only the rides given to them (ADR 0042).
export async function GET(request: Request) {
  return api(request, async (ctx) => json(await driverRides(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
