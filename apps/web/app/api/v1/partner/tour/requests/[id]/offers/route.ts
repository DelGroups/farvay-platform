import { api, body, idempotent } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { sendTourOffer, TourOfferInput } from '@/server/partner/tour';

// The company's price for the whole private tour, once per request (ADR 0030).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, TourOfferInput);
    return idempotent(ctx, async () => ({ status: 201, body: await sendTourOffer(ctx.db, p, id, input) }));
  });
}
