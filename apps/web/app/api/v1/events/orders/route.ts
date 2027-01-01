import { api, body, idempotent, origin } from '@/server/http';
import { createEventOrder, EventOrderInput } from '@/server/event-tickets/service';

// Keeps the chosen seats for 10 minutes at the published prices. Name and email come now or on the details step.
// The answer has `continueUrl`: the payment page. The order is read, cancelled and listed with the ticket orders.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, EventOrderInput);
    return idempotent(ctx, async () => {
      const { order, payment } = await createEventOrder(ctx.db, ctx.user.id, input, request.headers.get('idempotency-key')!);
      return {
        status: 201,
        body: {
          order,
          payment: {
            id: payment.id,
            amount: payment.amountMinor / 100,
            currency: payment.currency,
            status: payment.status,
          },
          continueUrl: new URL(`/pay/sandbox/${payment.id}`, origin(request)).toString(),
        },
      };
    });
  });
}
