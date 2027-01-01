import { api, body, idempotent } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { sendWayOffer, WayOfferInput } from '@/server/way';

// One price for every car part of the trip, with a whole-manat share per part (ADR 0040). A new one replaces the old.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const { id } = await params;
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, WayOfferInput);
    return idempotent(ctx, async () => ({ status: 201, body: await sendWayOffer(ctx.db, p, id, input) }));
  });
}
