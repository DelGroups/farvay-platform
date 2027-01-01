import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { like } from '@/server/community/posts';

type P = { params: Promise<{ id: string }> };

// PUT to like, DELETE to take it back. Safe to repeat.
export function PUT(request: Request, { params }: P) {
  return api(request, async (ctx) => json(await like(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).id, true)));
}

export function DELETE(request: Request, { params }: P) {
  return api(request, async (ctx) => json(await like(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).id, false)));
}
