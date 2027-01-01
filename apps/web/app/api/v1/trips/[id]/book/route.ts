import { api, body, idempotent } from '@/server/http';
import { BookTripInput, bookTrip } from '@/server/way';

// Holds the chosen parts of the traveller's trip and opens one payment page for them (ADR 0040). Nothing is paid here.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const { id } = await params;
    const input = await body(request, BookTripInput);
    const key = ctx.request.headers.get('idempotency-key') ?? '';
    return idempotent(ctx, async () => ({ status: 201, body: await bookTrip(ctx.db, ctx.user.id, id, input, key) }));
  });
}
