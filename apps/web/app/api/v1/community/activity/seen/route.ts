import { api, json } from '@/server/http';
import { activitySeen } from '@/server/community/messages';
import { profileOf } from '@/server/community/people';

// You looked at Activity: the items so far are no longer new.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const me = await profileOf(ctx.db, ctx.user.id);
    return json(me ? await activitySeen(ctx.db, me) : { seenAt: null });
  });
}
