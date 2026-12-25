import { api, json } from '@/server/http';
import { trips } from '@/server/me';

export function GET(request: Request) {
  return api(request, async (ctx) => json(await trips(ctx.db, ctx.user.id)));
}
