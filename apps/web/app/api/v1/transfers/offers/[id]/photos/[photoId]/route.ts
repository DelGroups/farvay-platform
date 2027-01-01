import { api } from '@/server/http';
import { offerPhotoFile } from '@/server/partner/photos';
import { photoResponse } from '@/server/storage/response';

// A checked photo of the car behind an offer (ADR 0048), only for the traveller whose request it answers. Never public.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  return api(request, async (ctx) => photoResponse(await offerPhotoFile(ctx.db, ctx.user.id, id, photoId)));
}
