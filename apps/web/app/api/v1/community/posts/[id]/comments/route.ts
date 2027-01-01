import { api, body, idempotent } from '@/server/http';
import { authorView, json, readApi } from '@/server/community/api';
import { requireMember } from '@/server/community/people';
import { comment, CommentInput, commentsOf } from '@/server/community/posts';

type P = { params: Promise<{ id: string }> };

const view = (c: { id: string; text: string; createdAt: Date; hiddenAt: Date | null; authorId: string }, a: Parameters<typeof authorView>[0], me: string | null) => ({
  id: c.id,
  text: c.text,
  author: authorView(a),
  mine: c.authorId === me,
  hidden: Boolean(c.hiddenAt),
  createdAt: c.createdAt.toISOString(),
});

export function GET(request: Request, { params }: P) {
  return readApi(request, async ({ db, user }) => {
    const rows = await commentsOf(db, user ? { id: user.id } : null, (await params).id);
    return json({ items: rows.map((r) => view(r.c, r.a, user?.id ?? null)), nextCursor: null });
  });
}

// A comment. Phone numbers, emails and links are removed before anyone sees it ("removed": true says so).
export function POST(request: Request, { params }: P) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const input = await body(request, CommentInput);
    const id = (await params).id;
    return idempotent(ctx, async () => {
      const made = await comment(ctx.db, me, id, input.text);
      return { status: 201, body: { comment: view(made.comment, me, me.userId), removed: made.removed } };
    });
  });
}
