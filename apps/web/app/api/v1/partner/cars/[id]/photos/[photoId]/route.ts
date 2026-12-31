import { api } from '@/server/http';
import { partnerPhotoFile } from '@/server/partner/photos';
import { partnerOf } from '@/server/partner/service';
import { photoResponse } from '@/server/storage/response';

// One photo of the company's own car. Never public, never cached by shared caches.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  return api(request, async (ctx) => photoResponse(await partnerPhotoFile(ctx.db, await partnerOf(ctx.db, ctx.user), id, photoId)));
}
