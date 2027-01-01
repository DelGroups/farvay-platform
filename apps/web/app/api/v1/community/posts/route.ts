import { api, idempotent, origin } from '@/server/http';
import { cardView, json, readApi, readPostInput } from '@/server/community/api';
import { requireMember } from '@/server/community/people';
import { byHandle } from '@/server/community/people';
import { createPost, getPost, listPosts } from '@/server/community/posts';

// Posts by a person (?author=<handle>), from a place (?place=Sheki), or stories (?kind=story). Newest first, paged.
export function GET(request: Request) {
  return readApi(request, async ({ db, user }) => {
    const q = new URL(request.url).searchParams;
    const author = q.get('author') ? (await byHandle(db, q.get('author')!)).userId : undefined;
    const kind = q.get('kind') === 'story' ? 'story' : 'post';
    const place = (q.get('place') ?? q.get('q') ?? '').slice(0, 60) || undefined;
    const page = await listPosts(db, user ? { id: user.id } : null, { kind, authorId: author, place, cursor: q.get('cursor'), limit: Number(q.get('limit') ?? 20) || 20 });
    const base = origin(request);
    return json({ items: page.items.map((c) => cardView(c, base, user?.id ?? null)), nextCursor: page.nextCursor });
  });
}

// A new post or story. JSON, or multipart/form-data with up to 6 "photos" files. Needs an Idempotency-Key.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const { input, photos } = await readPostInput(request);
    return idempotent(ctx, async () => {
      const made = await createPost(ctx.db, me, input, photos);
      const card = await getPost(ctx.db, { id: me.userId }, made.id);
      return { status: 201, body: { post: cardView(card, origin(request), me.userId), removed: made.removed } };
    });
  });
}
