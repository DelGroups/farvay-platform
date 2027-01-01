import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { showNow } from '@/server/community/posts';

// "I have left": a post or story kept back until the author left the place shows from now.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const p = await showNow(ctx.db, me, (await params).id);
    return json({ shown: true, shownAt: p.shownAt?.toISOString() ?? null });
  });
}
