import { adminApi } from '@/server/admin/http';
import { photoForTeam } from '@/server/community/moderation';
import { notFound } from '@/server/errors';
import { fileStore } from '@/server/storage';
import { photoResponse } from '@/server/storage/response';

// A photo of a reported post, small size (owners and support).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => {
    const f = await fileStore(db).get(await photoForTeam(db, id.slice(0, 64)));
    if (!f) throw notFound('photo');
    return photoResponse(f);
  });
}
