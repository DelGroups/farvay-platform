import { api, json, origin } from '@/server/http';
import { authorView, messageView } from '@/server/community/api';
import { decline, messagesOf } from '@/server/community/messages';
import { requireMember } from '@/server/community/people';

// One conversation. ?after=<message id> gives only newer messages (poll every few seconds while it is open).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const r = await messagesOf(ctx.db, me, id, new URL(request.url).searchParams.get('after'));
    const base = origin(request);
    return json({ id: r.thread.id, state: r.state, with: authorView(r.with), messages: r.messages.map((m) => messageView(m, me.userId, r.shared, base)) });
  });
}

// Delete a request sent to you. The sender is not told.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await decline(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), id)));
}
