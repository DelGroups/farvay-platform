import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { deleteComment } from '@/server/community/posts';

// The writer, or the owner of the post, removes a comment.
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    await deleteComment(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).id);
    return json({ deleted: true });
  });
}
