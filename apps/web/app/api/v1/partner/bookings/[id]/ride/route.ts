import { api, body, idempotent } from '@/server/http';
import { AssignInput, assignRide } from '@/server/partner/ride';
import { partnerOf } from '@/server/partner/service';

// The company gives a paid booking to one of its drivers and ready cars (or changes them before the driver sets off).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, AssignInput);
    return idempotent(ctx, async () => ({ status: 200, body: { ride: await assignRide(ctx.db, p, id, input) } }));
  });
}
