import { api, json } from '@/server/http';
import { listOffers, requestView } from '@/server/transfers/service';

// Offers arrive over time. Ask again until stillComing is false (every few seconds is fine).
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const r = await listOffers(ctx.db, ctx.user.id, (await params).id);
    return json({ request: requestView(r.request), offers: r.offers, stillComing: r.stillComing });
  });
}
