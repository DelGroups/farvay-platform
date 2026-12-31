import { api, body, idempotent } from '@/server/http';
import { answerPriceQuestion, PriceAnswer } from '@/server/partner/hotel';
import { partnerOf } from '@/server/partner/service';

// The hotel's answer: a lower total for the stay, or null for no lower price.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, PriceAnswer);
    return idempotent(ctx, async () => ({ status: 200, body: { answer: await answerPriceQuestion(ctx.db, p, id, input) } }));
  });
}
