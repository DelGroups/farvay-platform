import { api, json } from '@/server/http';
import { companyPositions } from '@/server/partner/position';
import { partnerOf } from '@/server/partner/service';

// The company's live map: its drivers at work, for the owner and office only (ADR 0047).
export async function GET(request: Request) {
  return api(request, async (ctx) => json(await companyPositions(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
