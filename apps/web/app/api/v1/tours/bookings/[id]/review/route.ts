import { api, body, idempotent, json } from '@/server/http';
import { myReview, ReviewInput, writeReview } from '@/server/reviews';

// The traveller's review of their own finished tour (ADR 0045): read it, or write it once.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json({ review: await myReview(ctx.db, ctx.user.id, id, 'tour') }));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const input = await body(request, ReviewInput);
    return idempotent(ctx, async () => ({ status: 201, body: { review: await writeReview(ctx.db, ctx.user.id, id, input, 'tour') } }));
  });
}
