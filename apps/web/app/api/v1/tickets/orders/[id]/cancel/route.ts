import { api, idempotent } from '@/server/http';
import { cancelOrder } from '@/server/tickets/service';

// Each ticket's own rule decides: sights and the boat give all the money back; an event ticket gives back its own share.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const id = (await params).id;
    return idempotent(ctx, async () => {
      const r = await cancelOrder(ctx.db, ctx.user.id, id);
      return { status: 200, body: { order: r.order, refund: r.refund, currency: 'AZN' } };
    });
  });
}
