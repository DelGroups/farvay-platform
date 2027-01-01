import { json, readApi } from '@/server/community/api';
import { PlanQuery, planFromPost } from '@/server/community/chista';

// "Plan this with Chista": a draft trip to the post's town with an estimate and a link to the trip planner.
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return readApi(request, async ({ db, user }) => {
    const q = PlanQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await planFromPost(db, user ? { id: user.id } : null, (await params).id, q));
  });
}
