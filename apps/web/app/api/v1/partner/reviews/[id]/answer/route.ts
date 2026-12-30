import { api, body, idempotent } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { answerReview, AnswerInput } from '@/server/reviews';

// The owner or office staff answer one of their company's reviews, once.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, AnswerInput);
    return idempotent(ctx, async () => ({ status: 200, body: { review: await answerReview(ctx.db, p, id, input) } }));
  });
}
