import { listMessages, MessageInput, postMessage } from '@/server/chat';
import { api, body, idempotent, json } from '@/server/http';

// Ride chat (ADR 0042): the traveller and the company's driver or office. Text is the writer's own words: escape it when showing it.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await listMessages(ctx.db, ctx.user, id)));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const input = await body(request, MessageInput);
    return idempotent(ctx, async () => ({ status: 201, body: await postMessage(ctx.db, ctx.user, id, input) }));
  });
}
