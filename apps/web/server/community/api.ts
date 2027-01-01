import sharp from 'sharp';
import { currentUser } from '../auth';
import { ApiError } from '../errors';
import { failure, json } from '../http';
import { getDb, type Db } from '../db';
import { initials, personView, type Profile } from './people';
import { PostInput, type Card, type NewPhoto } from './posts';

/* The API's shapes for Community (ADR 0041): the site's own scripts, the phone apps and AI agents all use these. */

export type Maybe = { db: Db; user: { id: string; email: string; anonymous: boolean } | null; request: Request };

/** Reading is open to everyone; signing in only adds what is yours (liked by me, followers-only posts). */
export async function readApi(request: Request, fn: (ctx: Maybe) => Promise<Response>) {
  try {
    const db = await getDb();
    return await fn({ db, user: await currentUser(request), request });
  } catch (e) {
    return failure(e);
  }
}

const abs = (base: string, u: string) => (u.startsWith('http') ? u : `${base}${u}`);

export function authorView(p: Profile) {
  return { handle: p.handle, name: p.name, initials: initials(p.name), colour: p.colour, idChecked: Boolean(p.idCheckedAt), sample: p.sample, avatarUrl: null as string | null };
}

export function cardView(c: Card, base: string, viewerId: string | null) {
  const p = c.post;
  return {
    id: p.id,
    kind: p.kind,
    author: authorView(c.author),
    caption: p.caption,
    place: p.place || null,
    audience: p.audience,
    attach: p.attach ?? null,
    booked: p.booked,
    sample: p.sample,
    photos: c.photos.map((ph) => ({
      url: abs(base, ph.src ? `${ph.src}.webp` : `/api/v1/community/photos/${ph.id}`),
      smallUrl: abs(base, ph.src ? `${ph.src}-s.webp` : `/api/v1/community/photos/${ph.id}?size=small`),
      width: ph.width,
      height: ph.height,
      alt: ph.alt,
    })),
    likes: c.likes,
    comments: c.comments,
    likedByMe: c.likedByMe,
    savedByMe: c.savedByMe,
    mine: viewerId === p.authorId,
    shown: Boolean(p.shownAt),
    hidden: Boolean(p.hiddenAt),
    createdAt: (p.shownAt ?? p.createdAt).toISOString(),
    url: `${base}/community/post/${p.id}`,
  };
}

export { personView };

const MAX_PHOTO = 4 * 1024 * 1024;
const FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'heif']);

/** Every photo is made again on the server: upright, at most 1600 px (and 640 px for lists), WebP, nothing else kept. */
export async function cleanCommunityPhoto(input: Uint8Array): Promise<NewPhoto> {
  if (input.byteLength > MAX_PHOTO) throw new ApiError(413, 'photo_too_big', 'A photo is bigger than 4 MB.');
  try {
    const meta = await sharp(input, { limitInputPixels: 60_000_000 }).metadata();
    if (!meta.format || !FORMATS.has(meta.format)) throw new Error('format');
    const big = await sharp(input, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    if (big.info.width < 200 || big.info.height < 200) throw new ApiError(422, 'photo_too_small', 'This photo is too small.');
    const small = await sharp(big.data).resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 74 }).toBuffer({ resolveWithObject: true });
    return { bytes: new Uint8Array(big.data), type: 'image/webp', width: big.info.width, height: big.info.height, small: new Uint8Array(small.data), smallWidth: small.info.width, smallHeight: small.info.height };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(415, 'not_a_photo', 'A file is not a photo we can read. Use JPEG, PNG, WebP or AVIF (on iPhone: Settings, Camera, Formats, Most compatible).');
  }
}

/** A new post: JSON, or a form with the same fields and up to 6 files named "photos". */
export async function readPostInput(request: Request) {
  const type = request.headers.get('content-type') ?? '';
  if (type.startsWith('multipart/form-data')) {
    // Our own server has no body cap in front of it: 6 photos of 4 MB and the words, at most.
    if (Number(request.headers.get('content-length') ?? 0) > 26e6) throw new ApiError(413, 'too_big', 'These photos are too big together.');
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, 'invalid_form', 'The form could not be read.');
    }
    const str = (k: string) => {
      const v = form.get(k);
      return typeof v === 'string' ? v : undefined;
    };
    const input = PostInput.parse({
      kind: str('kind') || undefined,
      city: str('city') || undefined,
      caption: str('caption') ?? '',
      place: str('place') || undefined,
      audience: str('audience') || undefined,
      showAfterLeaving: str('showAfterLeaving') === 'true',
      tripId: str('tripId') || undefined,
    });
    const files = form.getAll('photos').filter((f): f is File => typeof f !== 'string');
    if (files.length > 6) throw new ApiError(422, 'too_many_photos', 'Up to 6 photos in one post.');
    const photos: NewPhoto[] = [];
    for (const f of files) photos.push(await cleanCommunityPhoto(new Uint8Array(await f.arrayBuffer())));
    return { input, photos };
  }
  const text = await request.text();
  let raw: unknown = {};
  if (text)
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ApiError(400, 'invalid_json', 'The body is not valid JSON.');
    }
  return { input: PostInput.parse(raw), photos: [] as NewPhoto[] };
}

export { json };

/** A message as the API gives it: the words are the writer's own, escape them when showing them. */
export function messageView(m: { id: string; authorId: string; text: string; postId: string | null; createdAt: Date }, me: string, shared?: Map<string, Card | null>, base = '') {
  const post = m.postId ? (shared?.get(m.postId) ?? null) : null;
  return {
    id: m.id,
    mine: m.authorId === me,
    text: m.text,
    post: post ? { id: post.post.id, url: `${base}/community/post/${post.post.id}`, author: authorView(post.author), caption: post.post.caption.slice(0, 120) } : null,
    createdAt: m.createdAt.toISOString(),
  };
}
