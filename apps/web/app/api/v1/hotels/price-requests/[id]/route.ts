import { api, json } from '@/server/http';
import { getPriceRequest } from '@/server/hotels/service';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await getPriceRequest(ctx.db, ctx.user.id, (await params).id)));
}
