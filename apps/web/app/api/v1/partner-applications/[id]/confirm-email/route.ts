import { api, json } from '@/server/http';
import { confirmApplicationEmail } from '@/server/partner/service';

// The applicant confirms the application's email by calling this while signed in with that email.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => json(await confirmApplicationEmail(ctx.db, (await params).id, ctx.user)));
}
