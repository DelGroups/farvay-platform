import { api, body, json } from '@/server/http';
import { PositionInput, sendPosition } from '@/server/partner/position';
import { partnerOf } from '@/server/partner/service';

// The driver's phone says where it is, between "on the way" and pickup (ADR 0021). Only the newest reading is kept.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await sendPosition(ctx.db, await partnerOf(ctx.db, ctx.user), id, await body(request, PositionInput))));
}
