import { api, json } from '@/server/http';
import { myCase } from '@/server/support/service';

// One of the traveller's own cases with its messages. Anyone else's looks like no case (404).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json({ case: await myCase(ctx.db, ctx.user.id, id) }));
}
