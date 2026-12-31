import { api, idempotent, origin } from '@/server/http';
import { chooseTourOffer } from '@/server/tours';

// Chooses a company's offer for a private tour. The answer has `continueUrl`: the payment page (15 minutes to pay).
export function POST(request: Request, { params }: { params: Promise<{ id: string; offerId: string }> }) {
  return api(request, async (ctx) => {
    const { id, offerId } = await params;
    return idempotent(ctx, async () => {
      const { booking, payment } = await chooseTourOffer(ctx.db, ctx.user.id, id, offerId, request.headers.get('idempotency-key')!);
      return {
        status: 200,
        body: {
          booking,
          payment: { id: payment.id, amount: payment.amountMinor / 100, currency: payment.currency, status: payment.status },
          continueUrl: new URL(`/pay/sandbox/${payment.id}`, origin(request)).toString(),
        },
      };
    });
  });
}
