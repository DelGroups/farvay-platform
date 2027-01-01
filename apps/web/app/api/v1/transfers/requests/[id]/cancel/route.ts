import { api, json } from '@/server/http';
import { cancelRequest, requestView } from '@/server/transfers/service';

/** Stops a request that is still waiting for a driver (ADR 0032). Only the traveller who sent it; nothing is owed. */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json({ request: requestView(await cancelRequest(ctx.db, ctx.user.id, (await params).id)) }));
}
