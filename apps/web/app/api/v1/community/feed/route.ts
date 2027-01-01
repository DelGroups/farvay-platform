import { origin } from '@/server/http';
import { cardView, json, readApi } from '@/server/community/api';
import { listPosts } from '@/server/community/posts';

// The feed: newest public posts (and, when signed in, followers-only posts of people you follow and your own).
// ?following=1 shows only people you follow. Paged with ?cursor=<nextCursor>.
export function GET(request: Request) {
  return readApi(request, async ({ db, user }) => {
    const q = new URL(request.url).searchParams;
    const page = await listPosts(db, user ? { id: user.id } : null, { kind: 'post', cursor: q.get('cursor'), limit: Number(q.get('limit') ?? 20) || 20, followingOnly: q.get('following') === '1' });
    const base = origin(request);
    return json({ items: page.items.map((c) => cardView(c, base, user?.id ?? null)), nextCursor: page.nextCursor });
  });
}
