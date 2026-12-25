import { api, idempotent } from '@/server/http';
import { partnerOf, withdrawOffer } from '@/server/partner/service';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    return idempotent(ctx, async () => ({ status: 200, body: { offer: await withdrawOffer(ctx.db, p, id) } }));
  });
}
