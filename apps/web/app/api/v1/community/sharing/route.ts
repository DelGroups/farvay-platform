import { api, body, idempotent, json } from '@/server/http';
import { profileOf, requireMember } from '@/server/community/people';
import { IntentInput, mySharing, turnOn } from '@/server/community/sharing';
import { intentView, matchView } from '@/server/community/sharing-api';

// Your trip sharing: each road and day with its matches (up to three), your waiting requests, or your group.
export function GET(request: Request) {
  return api(request, async (ctx) => {
    const me = await profileOf(ctx.db, ctx.user.id);
    if (!me) return json({ items: [] });
    const list = await mySharing(ctx.db, me);
    return json({
      items: list.map((x) => ({ ...intentView(x.intent), group: x.groupId, asked: x.asked.map((a) => ({ id: a.id, target: a.targetId, at: a.createdAt.toISOString() })), matches: x.matches.map(matchView) })),
    });
  });
}

// Turn sharing on for a road and a day: { from, to, day, flexible, people, bags: { small, medium, large }, area, leaveFrom, leaveTo, language }.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const input = await body(request, IntentInput);
    return idempotent(ctx, async () => ({ status: 201, body: { sharing: intentView(await turnOn(ctx.db, me, input)) } }));
  });
}
