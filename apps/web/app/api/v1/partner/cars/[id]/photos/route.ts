import { ApiError } from '@/server/errors';
import { api, json } from '@/server/http';
import { addPhoto, carPhotos, MAX_BYTES } from '@/server/partner/photos';
import { partnerOf } from '@/server/partner/service';

// A car's ten photos for its check (GET), and a new photo of one shot (POST multipart: shot, photo). ADR 0019.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => json(await carPhotos(ctx.db, await partnerOf(ctx.db, ctx.user), id)));
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES + 64 * 1024)
      throw new ApiError(413, 'photo_too_big', 'The photo is bigger than 12 MB. Take it again with the phone camera.');
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, 'bad_form', 'Send multipart/form-data with "shot" (0 to 9) and "photo" (the picture).');
    }
    const photo = form.get('photo');
    if (!(photo instanceof Blob)) throw new ApiError(400, 'bad_form', 'Send the picture in the field "photo".');
    const bytes = new Uint8Array(await photo.arrayBuffer());
    return json({ photo: await addPhoto(ctx.db, p, id, Number(form.get('shot')), bytes) }, 201);
  });
}
