import { api, idempotent } from '@/server/http';
import { cancelTourBooking } from '@/server/tours';

// Takes a private request back, or cancels a booking: all the money back until 24 hours before (3 days for two-day tours).
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const id = (await params).id;
    return idempotent(ctx, async () => {
      const r = await cancelTourBooking(ctx.db, ctx.user.id, id);
      return { status: 200, body: { booking: r.booking, refund: r.refund, currency: 'AZN' } };
    });
  });
}
