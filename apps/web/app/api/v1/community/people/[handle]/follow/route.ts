import { api, json } from '@/server/http';
import { follow, requireMember } from '@/server/community/people';

type P = { params: Promise<{ handle: string }> };

// PUT to follow, DELETE to undo. Safe to repeat.
export function PUT(request: Request, { params }: P) {
  return api(request, async (ctx) => {
    await follow(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).handle, true);
    return json({ following: true });
  });
}

export function DELETE(request: Request, { params }: P) {
  return api(request, async (ctx) => {
    await follow(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).handle, false);
    return json({ following: false });
  });
}
