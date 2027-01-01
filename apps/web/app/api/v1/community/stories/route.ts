import { origin } from '@/server/http';
import { authorView, cardView, json, readApi } from '@/server/community/api';
import { listPosts } from '@/server/community/posts';

// 24-hour stories, one item per person (their photos oldest first), people you follow first.
export function GET(request: Request) {
  return readApi(request, async ({ db, user }) => {
    const page = await listPosts(db, user ? { id: user.id } : null, { kind: 'story', limit: 120 });
    const base = origin(request);
    const by = new Map<string, typeof page.items>();
    for (const c of [...page.items].reverse()) by.set(c.author.userId, [...(by.get(c.author.userId) ?? []), c]);
    return json({
      items: [...by.values()].map((l) => ({ author: authorView(l[0]!.author), stories: l.map((c) => cardView(c, base, user?.id ?? null)) })),
      nextCursor: null,
    });
  });
}
