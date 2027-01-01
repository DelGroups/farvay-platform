import { json, personView, readApi } from '@/server/community/api';
import { blockedBetween, byHandle, counts, following } from '@/server/community/people';
import { notFound } from '@/server/errors';

// A public profile. Posts: GET /api/v1/community/posts?author=<handle>.
export function GET(request: Request, { params }: { params: Promise<{ handle: string }> }) {
  return readApi(request, async ({ db, user }) => {
    const p = await byHandle(db, (await params).handle);
    if ((await blockedBetween(db, user?.id ?? null)).has(p.userId)) throw notFound('person');
    const c = (await counts(db, [p.userId])).get(p.userId)!;
    const f = await following(db, user?.id ?? null);
    return json({ person: { ...personView(p, c), followedByMe: f.has(p.userId), me: user?.id === p.userId } });
  });
}
