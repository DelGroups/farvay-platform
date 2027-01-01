import { api, json } from '@/server/http';
import { profileOf } from '@/server/community/people';
import { asksForMe } from '@/server/community/sharing';
import { intentView } from '@/server/community/sharing-api';
import { authorView } from '@/server/community/api';

// Requests to join a trip you are in, waiting for your yes or no (24 hours; no answer counts as no).
export function GET(request: Request) {
  return api(request, async (ctx) => {
    const me = await profileOf(ctx.db, ctx.user.id);
    if (!me) return json({ items: [] });
    return json({
      items: (await asksForMe(ctx.db, me)).map((a) => ({ id: a.ask.id, person: authorView(a.profile), sharing: { ...intentView(a.intent), language: undefined }, message: a.ask.message, until: a.until.toISOString() })),
    });
  });
}
