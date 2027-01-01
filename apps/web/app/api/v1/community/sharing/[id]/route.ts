import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { turnOff } from '@/server/community/sharing';

// Turn sharing off for this road and day. It also leaves a group and withdraws waiting requests.
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    return json(await turnOff(ctx.db, me, (await params).id));
  });
}
