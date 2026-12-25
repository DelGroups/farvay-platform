import { api, json } from '@/server/http';
import { bookingView, getBooking } from '@/server/hotels/service';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const { booking, alternatives } = await getBooking(ctx.db, ctx.user.id, (await params).id);
    return json({ booking: bookingView(booking), ...(alternatives ? { alternatives } : {}) });
  });
}
