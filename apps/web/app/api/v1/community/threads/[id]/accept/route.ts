import { api, json } from '@/server/http';
import { accept } from '@/server/community/messages';
import { requireMember } from '@/server/community/people';

// Accept a message request sent to you.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await accept(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), id)));
}
