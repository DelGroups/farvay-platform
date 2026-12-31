import { adminApi } from '@/server/admin/http';
import { decideReview, DecideInput } from '@/server/admin/content';
import { body, json } from '@/server/http';

// Keep a reported review, or take it down (owners and support). Recorded with the person's name.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await decideReview(db, staff, id, await body(request, DecideInput))));
}
