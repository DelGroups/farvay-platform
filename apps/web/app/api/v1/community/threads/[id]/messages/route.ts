import { api, body, idempotent, origin } from '@/server/http';
import { messageView } from '@/server/community/api';
import { MessageInput, reply } from '@/server/community/messages';
import { requireMember } from '@/server/community/people';

// A message in a conversation: { text, post? }. Replying to a request accepts it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const input = await body(request, MessageInput);
    return idempotent(ctx, async () => {
      const r = await reply(ctx.db, me, id, input);
      return { status: 201, body: { message: messageView(r.message, me.userId, undefined, origin(request)), removed: r.removed } };
    });
  });
}
