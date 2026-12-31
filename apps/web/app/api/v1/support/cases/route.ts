import { api, body, idempotent, json } from '@/server/http';
import { CaseInput, caseView, createCase, myCases } from '@/server/support/service';

// "Something is wrong": the traveller's own cases, and a new one about one of their own bookings (ADR 0016).
export function GET(request: Request) {
  return api(request, async (ctx) => json({ cases: await myCases(ctx.db, ctx.user.id) }));
}

export function POST(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, CaseInput);
    return idempotent(ctx, async () => {
      const c = await createCase(ctx.db, ctx.user.id, input);
      return { status: 201, body: { case: caseView(c, []) } };
    });
  });
}
