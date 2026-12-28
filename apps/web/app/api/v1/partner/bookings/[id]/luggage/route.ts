import { api, body, idempotent } from '@/server/http';
import { confirmLuggage, LuggageAnswer, partnerOf } from '@/server/partner/service';

// After an automatic price is booked: the company says whether the stated bags fit the car.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, LuggageAnswer);
    return idempotent(ctx, async () => ({ status: 200, body: { booking: await confirmLuggage(ctx.db, p, id, input) } }));
  });
}
