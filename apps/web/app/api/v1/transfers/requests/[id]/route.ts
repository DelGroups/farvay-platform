import { api, json } from '@/server/http';
import { getRequest, requestView } from '@/server/transfers/service';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json({ request: requestView(await getRequest(ctx.db, ctx.user.id, (await params).id)) }));
}
