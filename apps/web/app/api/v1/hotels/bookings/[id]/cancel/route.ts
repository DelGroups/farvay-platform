import { api, idempotent } from '@/server/http';
import { bookingView, cancelBooking } from '@/server/hotels/service';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const id = (await params).id;
    return idempotent(ctx, async () => {
      const r = await cancelBooking(ctx.db, ctx.user.id, id);
      return { status: 200, body: { booking: bookingView(r.booking), refund: r.refund, chargedAtHotelCard: r.charge, currency: 'AZN' } };
    });
  });
}
