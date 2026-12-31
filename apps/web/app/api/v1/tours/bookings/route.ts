import { api, body, idempotent, json, origin } from '@/server/http';
import { createTourBooking, listTourBookings, TourBookingInput } from '@/server/tours';

export function GET(request: Request) {
  return api(request, async (ctx) => json(await listTourBookings(ctx.db, ctx.user.id)));
}

// A small group: seats at the fixed price, and `continueUrl` is the payment page.
// A private tour: a request to tour companies; their offers appear on the booking within 6 hours.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, TourBookingInput);
    return idempotent(ctx, async () => {
      const { booking, payment } = await createTourBooking(ctx.db, ctx.user.id, input, request.headers.get('idempotency-key')!);
      return {
        status: 201,
        body: {
          booking,
          ...(payment
            ? {
                payment: { id: payment.id, amount: payment.amountMinor / 100, currency: payment.currency, status: payment.status },
                continueUrl: new URL(`/pay/sandbox/${payment.id}`, origin(request)).toString(),
              }
            : {}),
        },
      };
    });
  });
}
