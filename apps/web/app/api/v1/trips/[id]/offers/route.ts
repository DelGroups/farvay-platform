import { api, json } from '@/server/http';
import { tripOffers } from '@/server/way';

// Every part of the traveller's own trip with its offers, and whole-way prices (ADR 0040). Another person's trip is a 404.
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await tripOffers(ctx.db, ctx.user.id, (await params).id)));
}
