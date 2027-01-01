import { api, json } from '@/server/http';
import { authorView } from '@/server/community/api';
import { activity } from '@/server/community/messages';
import { profileOf } from '@/server/community/people';

// Likes and comments on your posts, new followers and message requests, the last 30 days; isNew since you last looked.
export function GET(request: Request) {
  return api(request, async (ctx) => {
    const me = await profileOf(ctx.db, ctx.user.id);
    if (!me) return json({ items: [], nextCursor: null });
    const items = await activity(ctx.db, me);
    return json({
      items: items.map((i) => ({ kind: i.kind, who: authorView(i.who), postId: i.postId ?? null, threadId: i.threadId ?? null, text: i.text ?? null, at: i.at.toISOString(), isNew: i.isNew })),
      nextCursor: null,
    });
  });
}
