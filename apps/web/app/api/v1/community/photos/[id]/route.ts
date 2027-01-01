import { and, eq } from 'drizzle-orm';
import { communityPhoto } from '@/server/db/schema';
import { readApi } from '@/server/community/api';
import { getPost } from '@/server/community/posts';
import { fileStore } from '@/server/storage';
import { photoResponse } from '@/server/storage/response';
import { notFound } from '@/server/errors';

// A photo of a post, for whoever may see the post (?size=small for lists). Everyone-posts may be kept by browsers for a minute (a take-down or delete shows soon).
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return readApi(request, async ({ db, user }) => {
    const id = (await params).id;
    if (id.length > 64) throw notFound('photo');
    const [ph] = await db.select().from(communityPhoto).where(and(eq(communityPhoto.id, id)));
    if (!ph?.fileKey) throw notFound('photo');
    const card = await getPost(db, user ? { id: user.id } : null, ph.postId);
    const small = new URL(request.url).searchParams.get('size') === 'small';
    const f = await fileStore(db).get(small ? `${ph.fileKey}-s` : ph.fileKey);
    if (!f) throw notFound('photo');
    const res = photoResponse(f);
    if (card.post.audience === 'everyone' && card.post.shownAt && !card.post.hiddenAt) res.headers.set('cache-control', 'public, max-age=60');
    return res;
  });
}
