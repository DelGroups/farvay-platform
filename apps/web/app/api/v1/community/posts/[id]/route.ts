import { api, json as plain, origin } from '@/server/http';
import { cardView, json, readApi } from '@/server/community/api';
import { requireMember } from '@/server/community/people';
import { deletePost, getPost } from '@/server/community/posts';

type P = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: P) {
  return readApi(request, async ({ db, user }) => {
    const card = await getPost(db, user ? { id: user.id } : null, (await params).id);
    return json({ post: cardView(card, origin(request), user?.id ?? null) });
  });
}

// Only the author deletes a post; its photos go at once.
export function DELETE(request: Request, { params }: P) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    await deletePost(ctx.db, me, (await params).id);
    return plain({ deleted: true });
  });
}
