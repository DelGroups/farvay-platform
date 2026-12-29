import { api, body, idempotent, json, origin } from '@/server/http';
import { createOrder, listOrders, OrderInput } from '@/server/tickets/service';

export function GET(request: Request) {
  return api(request, async (ctx) => json(await listOrders(ctx.db, ctx.user.id)));
}

// Books tickets at the published prices. The answer has `continueUrl`: the payment page. Paid tickets get door codes.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, OrderInput);
    return idempotent(ctx, async () => {
      const { order, payment } = await createOrder(ctx.db, ctx.user.id, input, request.headers.get('idempotency-key')!);
      return {
        status: 201,
        body: {
          order,
          payment: { id: payment.id, amount: payment.amountMinor / 100, currency: payment.currency, status: payment.status },
          continueUrl: new URL(`/pay/sandbox/${payment.id}`, origin(request)).toString(),
        },
      };
    });
  });
}
