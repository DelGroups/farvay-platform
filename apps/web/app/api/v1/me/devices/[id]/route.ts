import { api, json } from '@/server/http';
import { removeDevice } from '@/server/push';

// Sign-out on a phone: it stops getting notices. Another person's phone is "not found".
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await removeDevice(ctx.db, ctx.user.id, id)));
}
