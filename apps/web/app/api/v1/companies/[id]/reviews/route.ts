import { getDb } from '@/server/db';
import { publicApi } from '@/server/http';
import { publicReviews } from '@/server/reviews';

// A company's public reviews and rating, for travellers and their AI agents (no sign-in, ADR 0025). No names: the month only.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicApi(async () => {
    const { id } = await params;
    const limit = Number(new URL(request.url).searchParams.get('limit') || 20) || 20;
    const db = await getDb();
    return Response.json(await publicReviews(db, id.slice(0, 80), limit), { headers: { 'cache-control': 'public, max-age=300' } });
  });
}
