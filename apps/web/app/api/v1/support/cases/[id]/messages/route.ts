import { api, body, idempotent, json } from '@/server/http';
import { MessageInput, travellerMessage } from '@/server/support/service';

// The traveller adds to their own open case.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const input = await body(request, MessageInput);
    return idempotent(ctx, async () => ({ status: 200, body: { case: await travellerMessage(ctx.db, ctx.user.id, id, input) } }));
  });
}
