import { json, readApi } from '@/server/community/api';
import { likers } from '@/server/community/posts';
import { authorView } from '@/server/community/api';

// Who liked a post.
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return readApi(request, async ({ db, user }) => json({ items: (await likers(db, user ? { id: user.id } : null, (await params).id)).map(authorView), nextCursor: null }));
}
