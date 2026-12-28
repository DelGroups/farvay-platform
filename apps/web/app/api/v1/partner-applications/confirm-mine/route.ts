import { api, json } from '@/server/http';
import { confirmMyApplications } from '@/server/partner/service';

// Confirms every waiting partner application for the signed-in email (signing in with it is the proof).
export function POST(request: Request) {
  return api(request, async (ctx) => json(await confirmMyApplications(ctx.db, ctx.user)));
}
