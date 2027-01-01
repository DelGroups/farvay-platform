import { api, body, idempotent, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { REASONS, report, ReportInput } from '@/server/community/posts';

// The reasons a traveller can pick (the same as the page's report form).
export function GET() {
  return json({ reasons: REASONS });
}

// Report a post, story, comment or profile. A person in our team decides every report; who reported stays private.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const input = await body(request, ReportInput);
    return idempotent(ctx, async () => {
      const out = await report(ctx.db, me, input);
      return { status: 201, body: out };
    });
  });
}
