import { adminApi } from '@/server/admin/http';
import { body, json } from '@/server/http';
import { askAgain, RedoInput } from '@/server/partner/photos';

// Ask the company to take one photo again, with a note they see (owners and support).
export async function POST(request: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await askAgain(db, staff, id, photoId, await body(request, RedoInput))));
}
