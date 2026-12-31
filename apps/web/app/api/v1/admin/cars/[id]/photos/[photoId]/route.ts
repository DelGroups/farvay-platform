import { adminApi } from '@/server/admin/http';
import { teamPhotoFile } from '@/server/partner/photos';
import { photoResponse } from '@/server/storage/response';

// One photo of a car, for the team's check (owners and support).
export async function GET(request: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => photoResponse(await teamPhotoFile(db, id, photoId)));
}
