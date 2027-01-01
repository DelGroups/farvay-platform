import { and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { z } from 'zod';
import type { Db } from '../db';
import { carPhoto, offer, partnerCar, provider, transferRequest } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { fileStore } from '../storage';
import type { Staff } from '../admin/access';
import { office, syncAutoCars } from './fleet';
import type { Partner } from './service';

/*
 * The ten photos of a car for its check (ADR 0019), as the partner panel asks for them: four outside, front and back
 * seats, boot, charger and water, child seat (only if the company has one), and the car's papers.
 * Every photo is made again on the server: turned upright, at most 1600 px, WebP, with nothing else kept (no place,
 * no phone details). The team looks at them and marks the car ready, or asks for one again with a note.
 */
export const SHOTS = ['Front corner', 'Back corner', 'Whole side', 'Straight front', 'Front seats', 'Back seat', 'Boot', 'Charger and water', 'Child seat', 'Car papers'];
export const PAPERS = 9;
const OPTIONAL = new Set([8]);
// The page makes each photo smaller before sending (about 0.5 MB); hosting refuses bodies over about 4.5 MB anyway.
export const MAX_BYTES = 4 * 1024 * 1024;
const FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'heif']);

/** Turns what the phone sent into the stored photo, or refuses it. */
export async function cleanPhoto(input: Uint8Array) {
  if (input.byteLength > MAX_BYTES) throw new ApiError(413, 'photo_too_big', 'The photo is bigger than 4 MB. Take it again with the phone camera.');
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: 60_000_000 }).metadata();
  } catch {
    throw new ApiError(415, 'not_a_photo', 'This file is not a photo. Use a JPEG, PNG, WebP or AVIF picture.');
  }
  if (!meta.format || !FORMATS.has(meta.format)) throw new ApiError(415, 'not_a_photo', 'Use a JPEG, PNG, WebP or AVIF picture.');
  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    out = await sharp(input, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    // An iPhone HEIC picture the server cannot read, or a broken file.
    throw new ApiError(415, 'not_a_photo', 'This photo could not be read. Take it with the camera in JPEG (on iPhone: Settings, Camera, Formats, Most compatible).');
  }
  const { data, info } = out;
  if (info.width < 480 || info.height < 360) throw new ApiError(422, 'photo_too_small', 'The photo is too small to check. Take it with the phone camera, not a screenshot.');
  return { bytes: new Uint8Array(data), type: 'image/webp', width: info.width, height: info.height };
}

async function ownCar(db: Db, p: Partner, carId: string) {
  const [c] = await db.select().from(partnerCar).where(and(eq(partnerCar.id, carId), eq(partnerCar.providerId, p.company.id)));
  if (!c || c.status === 'removed') throw notFound('car');
  return c;
}

/** The newest photo of each shot. */
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
async function newest(db: Db | Tx, carIds: string[]) {
  if (!carIds.length) return [];
  const rows = await db.select().from(carPhoto).where(inArray(carPhoto.carId, carIds)).orderBy(desc(carPhoto.createdAt));
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = `${r.carId}:${r.shot}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const photoView = (r: typeof carPhoto.$inferSelect, base: string) => ({
  id: r.id,
  shot: r.shot,
  name: SHOTS[r.shot],
  url: `${base}/${r.id}`,
  width: r.width,
  height: r.height,
  takenAt: r.createdAt.toISOString(),
  state: r.verdict === 'ok' ? 'checked' : r.verdict === 'redo' ? 'take_again' : 'waiting',
  note: r.verdict === 'redo' ? r.note : null,
});

/** What the company sees for one car: each shot and its state. Anyone on the company may look; papers only owner and office. */
export async function carPhotos(db: Db, p: Partner, carId: string) {
  const c = await ownCar(db, p, carId);
  const base = `/api/v1/partner/cars/${c.id}/photos`;
  const rows = (await newest(db, [c.id])).filter((r) => r.shot !== PAPERS || p.role !== 'driver');
  return {
    car: c.id,
    status: c.status,
    shots: SHOTS.map((name, shot) => ({ shot, name, optional: OPTIONAL.has(shot), photo: rows.find((r) => r.shot === shot) ? photoView(rows.find((r) => r.shot === shot)!, base) : null })),
  };
}

export async function addPhoto(db: Db, p: Partner, carId: string, shot: number, input: Uint8Array) {
  office(p);
  if (!Number.isInteger(shot) || shot < 0 || shot >= SHOTS.length) throw new ApiError(422, 'bad_shot', `Shot is a number from 0 to ${SHOTS.length - 1}.`);
  const c = await ownCar(db, p, carId);
  const count = (await db.select({ id: carPhoto.id }).from(carPhoto).where(eq(carPhoto.carId, c.id))).length;
  if (count >= 200) throw new ApiError(409, 'too_many_photos', 'This car has 200 photos already. Write to Ride2Room support.');
  const photo = await cleanPhoto(input);
  const id = newId();
  const fileKey = `cars/${c.id}/${id}.webp`;
  await fileStore(db).put(fileKey, photo);
  const actor = `partner:${p.userId}`;
  const [row] = await db
    .insert(carPhoto)
    .values({ id, carId: c.id, providerId: p.company.id, shot, fileKey, width: photo.width, height: photo.height, by: actor })
    .returning();
  await record(db, 'partner_car', c.id, 'partner_car.photo_added', actor, { photo: id, shot });
  return photoView(row!, `/api/v1/partner/cars/${c.id}/photos`);
}

/** One photo's bytes, for the company (papers: owner and office only). */
export async function partnerPhotoFile(db: Db, p: Partner, carId: string, photoId: string) {
  const c = await ownCar(db, p, carId);
  const [r] = await db.select().from(carPhoto).where(and(eq(carPhoto.id, photoId), eq(carPhoto.carId, c.id)));
  if (!r || (r.shot === PAPERS && p.role === 'driver')) throw notFound('photo');
  return file(db, r.fileKey);
}

async function file(db: Db, key: string) {
  const f = await fileStore(db).get(key);
  if (!f) throw notFound('photo');
  return f;
}

/* ---------- The team's check ---------- */

/** Cars waiting for their check, with how many of the needed photos are in. */
export async function carsToCheck(db: Db) {
  const cars = await db
    .select({ c: partnerCar, company: provider.name })
    .from(partnerCar)
    .innerJoin(provider, eq(provider.id, partnerCar.providerId))
    .where(inArray(partnerCar.status, ['checking', 'ready']))
    // Cars waiting for their first check come first, so many ready cars never push them out of the window.
    .orderBy(sql`${partnerCar.status} = 'ready'`, partnerCar.createdAt)
    .limit(500);
  const rows = await newest(db, cars.map((x) => x.c.id));
  // A ready car is listed again when it has new photos the team has not seen.
  const listed = cars.filter(({ c }) => c.status === 'checking' || rows.some((r) => r.carId === c.id && !r.verdict));
  return listed.slice(0, 200).map(({ c, company }) => {
    const mine = rows.filter((r) => r.carId === c.id);
    const needed = SHOTS.map((_, i) => i).filter((i) => !OPTIONAL.has(i));
    return {
      id: c.id,
      company,
      model: c.model,
      plate: c.plate,
      year: c.year,
      car: c.car,
      level: c.level,
      photos: mine.length,
      missing: needed.filter((i) => !mine.some((r) => r.shot === i)).map((i) => SHOTS[i]),
      takeAgain: mine.filter((r) => r.verdict === 'redo').length,
      status: c.status,
      newPhotos: mine.filter((r) => !r.verdict).length,
    };
  });
}

export async function carForTeam(db: Db, carId: string) {
  const [c] = await db.select().from(partnerCar).where(eq(partnerCar.id, carId));
  if (!c || c.status === 'removed') throw notFound('car');
  const base = `/api/v1/admin/cars/${c.id}/photos`;
  const rows = await newest(db, [c.id]);
  return {
    car: { id: c.id, model: c.model, plate: c.plate, year: c.year, car: c.car, level: c.level, status: c.status },
    shots: SHOTS.map((name, shot) => ({ shot, name, optional: OPTIONAL.has(shot), photo: rows.find((r) => r.shot === shot) ? photoView(rows.find((r) => r.shot === shot)!, base) : null })),
  };
}

export async function teamPhotoFile(db: Db, carId: string, photoId: string) {
  const [r] = await db.select().from(carPhoto).where(and(eq(carPhoto.id, photoId), eq(carPhoto.carId, carId)));
  if (!r) throw notFound('photo');
  return file(db, r.fileKey);
}

export const RedoInput = z.object({ note: z.string().trim().min(3).max(200) }).strict();

/** Ask for one photo again, with a note the company sees. */
export async function askAgain(db: Db, st: Staff, carId: string, photoId: string, input: z.infer<typeof RedoInput>) {
  const providerId = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(carPhoto).where(and(eq(carPhoto.id, photoId), eq(carPhoto.carId, carId))).for('update');
    if (!r) throw notFound('photo');
    if (r.verdict) throw new ApiError(409, 'already_checked', 'Somebody on the team already looked at this photo.');
    const by = `staff:${st.member.id}`;
    await tx.update(carPhoto).set({ verdict: 'redo', note: input.note, verdictBy: by, verdictAt: new Date() }).where(eq(carPhoto.id, r.id));
    await record(tx, 'partner_car', carId, 'partner_car.photo_take_again', by, { photo: r.id, shot: r.shot, note: input.note });
    // A ready car whose new photo is not right gets no requests until it is checked again.
    const back = await tx
      .update(partnerCar)
      .set({ status: 'checking' })
      .where(and(eq(partnerCar.id, carId), eq(partnerCar.status, 'ready')))
      .returning({ providerId: partnerCar.providerId });
    if (back.length) await record(tx, 'partner_car', carId, 'partner_car.back_to_checking', by, { photo: r.id });
    return back[0]?.providerId ?? null;
  });
  if (providerId) await syncAutoCars(db, providerId);
  return { ok: true };
}

/** The car is checked: every needed photo is in and none waits to be taken again. It gets requests from now on. */
export async function markReady(db: Db, st: Staff, carId: string) {
  const out = await db.transaction(async (tx) => {
    const [c] = await tx.select().from(partnerCar).where(eq(partnerCar.id, carId)).for('update');
    if (!c || c.status === 'removed') throw notFound('car');
    const rows = await newest(tx, [c.id]);
    if (c.status === 'ready' && !rows.some((r) => !r.verdict)) throw new ApiError(409, 'already_ready', 'This car is ready already, with no new photos.');
    const missing = SHOTS.map((_, i) => i).filter((i) => !OPTIONAL.has(i) && !rows.some((r) => r.shot === i));
    if (missing.length) throw new ApiError(409, 'photos_missing', `Photos still missing: ${missing.map((i) => SHOTS[i]).join(', ')}.`);
    if (rows.some((r) => r.verdict === 'redo')) throw new ApiError(409, 'photos_to_take_again', 'Some photos wait to be taken again.');
    const by = `staff:${st.member.id}`;
    const waiting = rows.filter((r) => !r.verdict).map((r) => r.id);
    if (waiting.length) await tx.update(carPhoto).set({ verdict: 'ok', verdictBy: by, verdictAt: new Date() }).where(inArray(carPhoto.id, waiting));
    await tx.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, c.id));
    await record(tx, 'partner_car', c.id, c.status === 'ready' ? 'partner_car.new_photos_checked' : 'partner_car.checked_ready', by, { photos: rows.map((r) => r.id) });
    return c.providerId;
  });
  await syncAutoCars(db, out);
  return { ok: true };
}

/** A car taken off the list: its papers are personal data, so their files go (the rows stay as history, with no file). */
export async function dropPapers(db: Db, carId: string) {
  const rows = await db.select().from(carPhoto).where(and(eq(carPhoto.carId, carId), eq(carPhoto.shot, PAPERS)));
  const store = fileStore(db);
  for (const r of rows) await store.remove(r.fileKey);
}

/* ---------- The traveller's view of an offer's car (ADR 0048) ---------- */

/**
 * What a traveller may see before booking: the whole side and the seats. Shots that show a number plate (front and back
 * corners, straight front, the open boot) and the charger close-up or the car papers stay out (ADR 0048).
 */
const FOR_TRAVELLERS = new Set([2, 4, 5]);

/**
 * The checked photos of the cars behind these offers: only a car the team marked ready, only photos the team passed,
 * only the side and the seats. Each link works only for the traveller whose request the offer answers.
 */
export async function offerCarPhotos(db: Db, offers: { id: string; carId: string | null }[]) {
  const carIds = [...new Set(offers.map((o) => o.carId).filter((x): x is string => !!x))];
  const out = new Map<string, { name: string; url: string; width: number; height: number }[]>();
  if (!carIds.length) return out;
  const ready = new Set((await db.select({ id: partnerCar.id }).from(partnerCar).where(and(inArray(partnerCar.id, carIds), eq(partnerCar.status, 'ready')))).map((c) => c.id));
  const rows = (await newest(db, [...ready])).filter((r) => r.verdict === 'ok' && FOR_TRAVELLERS.has(r.shot)).sort((a, b) => a.shot - b.shot);
  for (const o of offers)
    if (o.carId && ready.has(o.carId))
      out.set(
        o.id,
        rows.filter((r) => r.carId === o.carId).map((r) => ({ name: SHOTS[r.shot]!, url: `/api/v1/transfers/offers/${o.id}/photos/${r.id}`, width: r.width, height: r.height })),
      );
  return out;
}

/** One photo of an offer's car, for the traveller whose request it answers; anything else is "not found". */
export async function offerPhotoFile(db: Db, userId: string, offerId: string, photoId: string, now = new Date()) {
  const [o] = await db
    .select({ id: offer.id, carId: offer.carId })
    .from(offer)
    .innerJoin(transferRequest, eq(transferRequest.id, offer.requestId))
    .where(and(eq(offer.id, offerId), eq(transferRequest.customerId, userId), lte(offer.visibleAt, now)));
  if (!o || !o.carId) throw notFound('photo');
  const shown = (await offerCarPhotos(db, [o])).get(o.id) ?? [];
  if (!shown.some((x) => x.url.endsWith(`/${photoId}`))) throw notFound('photo');
  const [r] = await db.select().from(carPhoto).where(and(eq(carPhoto.id, photoId), eq(carPhoto.carId, o.carId)));
  if (!r) throw notFound('photo');
  return file(db, r.fileKey);
}
