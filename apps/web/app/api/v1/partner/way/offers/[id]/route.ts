import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { withdrawWayOffer } from '@/server/way';

// Takes back the company's own whole-way price while no traveller is paying for it (ADR 0040).
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await withdrawWayOffer(ctx.db, await partnerOf(ctx.db, ctx.user), (await params).id)));
}
