import { api, json } from '@/server/http';
import { getOrder } from '@/server/tickets/service';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await getOrder(ctx.db, ctx.user.id, (await params).id)));
}
