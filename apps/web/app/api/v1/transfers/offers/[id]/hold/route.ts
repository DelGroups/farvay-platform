import { api, body, idempotent } from '@/server/http';
import { bookingView, holdOffer, HoldInput } from '@/server/transfers/service';

// Takes an offer: the price is held for 15 minutes while the customer pays.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const input = await body(request, HoldInput);
    const { id } = await params;
    return idempotent(ctx, async () => ({ status: 201, body: { booking: bookingView(await holdOffer(ctx.db, ctx.user.id, id, input)) } }));
  });
}
