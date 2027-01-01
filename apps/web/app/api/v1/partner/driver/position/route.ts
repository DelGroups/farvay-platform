import { api, body, json } from '@/server/http';
import { PositionInput, shareAtWork, stopSharing } from '@/server/partner/position';
import { partnerOf } from '@/server/partner/service';

// A driver's own sign-in while at work: where the driver is, for the company's live map (ADR 0047). DELETE stops it.
export async function POST(request: Request) {
  return api(request, async (ctx) => json(await shareAtWork(ctx.db, await partnerOf(ctx.db, ctx.user), await body(request, PositionInput))));
}

export async function DELETE(request: Request) {
  return api(request, async (ctx) => json(await stopSharing(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
