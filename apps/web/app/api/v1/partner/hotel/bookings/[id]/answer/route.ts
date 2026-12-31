import { api, body, idempotent } from '@/server/http';
import { answerHotelBooking, HotelAnswer } from '@/server/partner/hotel';
import { partnerOf } from '@/server/partner/service';

// The hotel says yes or no to a booking within 30 minutes. Yes takes the held amount; no lets it go.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, HotelAnswer);
    return idempotent(ctx, async () => ({ status: 200, body: { booking: await answerHotelBooking(ctx.db, p, id, input) } }));
  });
}
