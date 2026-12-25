import { api, body, idempotent } from '@/server/http';
import { PriceRequestInput, createPriceRequest, getPriceRequest } from '@/server/hotels/service';

// "Ask for a better price": the same stay to some hotels. Hotels see the dates and guests, not who asks.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, PriceRequestInput);
    return idempotent(ctx, async () => {
      const r = await createPriceRequest(ctx.db, ctx.user.id, input);
      return { status: 201, body: await getPriceRequest(ctx.db, ctx.user.id, r.id) };
    });
  });
}
