import { adminApi } from '@/server/admin/http';
import { undoReview } from '@/server/admin/content';
import { json } from '@/server/http';

// Take back a decision about a reported review (the panel's undo). Recorded too.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await undoReview(db, staff, id)));
}
