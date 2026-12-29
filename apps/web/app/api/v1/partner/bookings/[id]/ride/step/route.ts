import { api, body, idempotent } from '@/server/http';
import { moveRide, StepInput } from '@/server/partner/ride';
import { partnerOf } from '@/server/partner/service';

// The driver's page: on the way, at the door, on board (with the traveller's 4-digit code), done.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, StepInput);
    return idempotent(ctx, async () => ({ status: 200, body: { ride: await moveRide(ctx.db, p, id, input) } }));
  });
}
