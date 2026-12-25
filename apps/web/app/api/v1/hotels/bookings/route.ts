import { api, body, idempotent, json, origin } from '@/server/http';
import { BookingInput, bookingView, createBooking, listBookings } from '@/server/hotels/service';

export function GET(request: Request) {
  return api(request, async (ctx) => json({ bookings: (await listBookings(ctx.db, ctx.user.id)).map(bookingView) }));
}

// Books a room. The answer has `continueUrl`: the payment page, where the card is charged, held, or only checked.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, BookingInput);
    return idempotent(ctx, async () => {
      const { booking, payment } = await createBooking(ctx.db, ctx.user.id, input, request.headers.get('idempotency-key')!);
      return {
        status: 201,
        body: {
          booking: bookingView(booking),
          payment: { id: payment.id, kind: payment.kind, amount: payment.amountMinor / 100, currency: payment.currency, status: payment.status },
          continueUrl: new URL(`/pay/sandbox/${payment.id}`, origin(request)).toString(),
        },
      };
    });
  });
}
