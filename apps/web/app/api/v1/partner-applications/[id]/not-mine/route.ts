import { api, json } from '@/server/http';
import { disownApplication } from '@/server/partner/service';

// The owner of the application's email says they did not send it: it is closed and can never be approved.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await disownApplication(ctx.db, (await params).id, ctx.user)));
}
