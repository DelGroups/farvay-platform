import { api, body, json } from '@/server/http';
import { LinkInput, linkDriver } from '@/server/partner/driver';
import { partnerOf } from '@/server/partner/service';

// The owner or office links a driver-role team member's sign-in to one of the company's drivers (ADR 0042).
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await linkDriver(ctx.db, await partnerOf(ctx.db, ctx.user), id, await body(request, LinkInput))));
}
