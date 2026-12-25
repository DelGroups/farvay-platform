import { api, body, idempotent } from '@/server/http';
import { OfferInput, partnerOf, sendOffer } from '@/server/partner/service';

// Send a price for one request. The traveller sees it at once, beside the other companies' prices.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, OfferInput);
    return idempotent(ctx, async () => ({ status: 201, body: { offer: await sendOffer(ctx.db, p, id, input) } }));
  });
}
