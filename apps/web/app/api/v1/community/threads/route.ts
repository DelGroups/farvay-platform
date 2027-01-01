import { api, idempotent, body, json, origin } from '@/server/http';
import { authorView, messageView } from '@/server/community/api';
import { send, StartInput, threads } from '@/server/community/messages';
import { profileOf, requireMember } from '@/server/community/people';

// Your conversations, newest first: state open, request (to you) or sent (your request, not yet accepted).
export function GET(request: Request) {
  return api(request, async (ctx) => {
    const me = await profileOf(ctx.db, ctx.user.id);
    if (!me) return json({ items: [], nextCursor: null });
    const list = await threads(ctx.db, me);
    return json({
      items: list.map((t) => ({ id: t.thread.id, state: t.state, with: authorView(t.with), last: t.last ? messageView(t.last, me.userId) : null, unread: t.unread, lastAt: t.thread.lastAt.toISOString() })),
      nextCursor: null,
    });
  });
}

// Write to someone: { to: handle, text, post? }. To a person who does not follow you it is a request (ADR 0041).
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const input = await body(request, StartInput);
    return idempotent(ctx, async () => {
      const r = await send(ctx.db, me, input);
      return { status: 201, body: { thread: { id: r.thread.id }, message: messageView(r.message, me.userId, undefined, origin(request)), removed: r.removed } };
    });
  });
}
