import { api, body, idempotent } from '@/server/http';
import { createRequest, listOffers, requestView, RequestInput } from '@/server/transfers/service';

// Ask drivers for offers (mode "offers"), take the fixed price at once (mode "fixed"), or Ride now (mode "now", ADR 0032).
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, RequestInput);
    return idempotent(ctx, async () => {
      const r = await createRequest(ctx.db, ctx.user.id, input);
      const fixed = input.mode === 'fixed' ? (await listOffers(ctx.db, ctx.user.id, r.id)).offers : undefined;
      return { status: 201, body: { request: requestView(r), ...(fixed ? { offers: fixed } : {}) } };
    });
  });
}
