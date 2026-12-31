import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import type { Staff } from '@/server/admin/access';
import { getDb } from '@/server/db';
import { carPhoto, event, partnerCar, provider } from '@/server/db/schema';
import { addCar, removeCar } from '@/server/partner/fleet';
import { addPhoto, askAgain, carPhotos, carsToCheck, cleanPhoto, markReady, partnerPhotoFile, teamPhotoFile } from '@/server/partner/photos';
import type { Partner } from '@/server/partner/service';

// Car photos for the check (ADR 0019), on an in-memory database with the stand-in file store: each photo is made again
// (upright, WebP, no place or phone details), only the company and the team see it, papers are hidden from drivers,
// and a car is ready only when every needed photo is in and checked.
test.skip(({ isMobile }) => isMobile, 'server rules: one size is enough');

const jpeg = (w = 1200, h = 900) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 40, g: 90, b: 160 } } })
    .jpeg()
    .withExif({ IFD0: { Make: 'PhoneMaker', Model: 'Secret phone' } })
    .toBuffer()
    .then((b) => new Uint8Array(b));

test('a car is ready only after its photos are in and checked, and only its company and the team see them', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const a = await mk(`ph-a-${tag}`);
  const b = await mk(`ph-b-${tag}`);
  const owner: Partner = { userId: `pa-${tag}`, email: `pa-${tag}@photo.example`, role: 'owner', company: a };
  const driver: Partner = { ...owner, userId: `pd-${tag}`, role: 'driver' };
  const other: Partner = { userId: `pb-${tag}`, email: `pb-${tag}@photo.example`, role: 'owner', company: b };
  const staff = { member: { id: `m-${tag}` } } as unknown as Staff;
  const car = await addCar(db, owner, { model: 'Toyota Camry, white', plate: `90-PH-${Date.now() % 1000}`, year: 2023, car: 'sedan', level: 'comfort' });

  // What is kept is a new picture: WebP, at most 1600 px, with no camera details.
  const clean = await cleanPhoto(await jpeg(3000, 2000));
  expect(clean.type).toBe('image/webp');
  expect(Math.max(clean.width, clean.height)).toBe(1600);
  const meta = await sharp(clean.bytes).metadata();
  expect(meta.format).toBe('webp');
  expect(meta.exif).toBeUndefined();
  await expect(cleanPhoto(new TextEncoder().encode('<svg onload=alert(1)>'))).rejects.toMatchObject({ status: 415 });
  await expect(cleanPhoto(await jpeg(300, 200))).rejects.toMatchObject({ status: 422, code: 'photo_too_small' });

  // Drivers and other companies cannot add; other companies cannot see.
  await expect(addPhoto(db, driver, car.id, 0, await jpeg())).rejects.toMatchObject({ status: 403 });
  await expect(addPhoto(db, other, car.id, 0, await jpeg())).rejects.toMatchObject({ status: 404 });
  await expect(addPhoto(db, owner, car.id, 12, await jpeg())).rejects.toMatchObject({ status: 422 });

  const sent = [];
  for (const shot of [0, 1, 2, 3, 4, 5, 6, 7, 9]) sent.push(await addPhoto(db, owner, car.id, shot, await jpeg()));
  expect(sent[0]).toMatchObject({ shot: 0, state: 'waiting' });
  await expect(carPhotos(db, other, car.id)).rejects.toMatchObject({ status: 404 });
  await expect(partnerPhotoFile(db, other, car.id, sent[0]!.id)).rejects.toMatchObject({ status: 404 });
  const mine = await partnerPhotoFile(db, owner, car.id, sent[0]!.id);
  expect(mine.type).toBe('image/webp');
  // The papers: the owner sees them, a driver does not.
  const papers = sent.find((x) => x.shot === 9)!;
  expect((await carPhotos(db, owner, car.id)).shots[9]!.photo).not.toBeNull();
  expect((await carPhotos(db, driver, car.id)).shots[9]!.photo).toBeNull();
  await expect(partnerPhotoFile(db, driver, car.id, papers.id)).rejects.toMatchObject({ status: 404 });

  // The team: the car is on the list; one photo is asked again, so the car cannot be ready yet.
  const waiting = (await carsToCheck(db)).find((c) => c.id === car.id)!;
  expect(waiting).toMatchObject({ photos: 9, missing: [], company: a.name });
  expect((await teamPhotoFile(db, car.id, papers.id)).type).toBe('image/webp');
  await askAgain(db, staff, car.id, sent[6]!.id, { note: 'The boot is closed. Open it, with one large suitcase inside.' });
  await expect(askAgain(db, staff, car.id, sent[6]!.id, { note: 'again' })).rejects.toMatchObject({ status: 409 });
  expect((await carPhotos(db, owner, car.id)).shots[6]!.photo).toMatchObject({ state: 'take_again', note: expect.stringMatching(/boot is closed/) });
  await expect(markReady(db, staff, car.id)).rejects.toMatchObject({ code: 'photos_to_take_again' });

  // A new boot photo: ready, every photo checked, and recorded.
  await addPhoto(db, owner, car.id, 6, await jpeg());
  await markReady(db, staff, car.id);
  expect((await db.select().from(partnerCar).where(eq(partnerCar.id, car.id)))[0]!.status).toBe('ready');
  await expect(markReady(db, staff, car.id)).rejects.toMatchObject({ status: 409 });
  const view = await carPhotos(db, owner, car.id);
  expect(view.shots.filter((x) => x.photo).every((x) => x.photo!.state === 'checked')).toBe(true);
  expect(view.shots[8]).toMatchObject({ optional: true, photo: null });
  expect((await carsToCheck(db)).some((c) => c.id === car.id)).toBe(false);
  const types = (await db.select().from(event).where(eq(event.entityId, car.id))).map((e) => e.type);
  expect(types).toEqual(expect.arrayContaining(['partner_car.photo_added', 'partner_car.photo_take_again', 'partner_car.checked_ready']));
  expect((await db.select().from(carPhoto).where(eq(carPhoto.carId, car.id))).length).toBe(10);

  // A new photo of a ready car goes to the team again; asked again, the car stops getting requests until it is checked.
  const swap = await addPhoto(db, owner, car.id, 0, await jpeg());
  expect((await carsToCheck(db)).find((c) => c.id === car.id)).toMatchObject({ status: 'ready', newPhotos: 1 });
  await askAgain(db, staff, car.id, swap.id, { note: 'This is not the same car.' });
  expect((await db.select().from(partnerCar).where(eq(partnerCar.id, car.id)))[0]!.status).toBe('checking');
  await addPhoto(db, owner, car.id, 0, await jpeg());
  await markReady(db, staff, car.id);
  const fresh = await addPhoto(db, owner, car.id, 1, await jpeg());
  await markReady(db, staff, car.id); // a ready car's new photos are checked
  expect((await carPhotos(db, owner, car.id)).shots[1]!.photo).toMatchObject({ id: fresh.id, state: 'checked' });

  // A car taken off the list: its papers' file is gone.
  await removeCar(db, owner, car.id);
  await expect(teamPhotoFile(db, car.id, papers.id)).rejects.toMatchObject({ status: 404 });
});

test('a car missing photos is not marked ready', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-m-${Date.now()}`;
  await db.insert(provider).values({ id: `ph-m-${tag}`, name: 'Missing (sample)', service: 'transfer', sample: true });
  const company = (await db.select().from(provider).where(eq(provider.id, `ph-m-${tag}`)))[0]!;
  const owner: Partner = { userId: `pm-${tag}`, email: `pm-${tag}@photo.example`, role: 'staff', company };
  const car = await addCar(db, owner, { model: 'Kia Sorento, grey', plate: `91-PH-${Date.now() % 1000}`, year: 2024, car: 'suv', level: 'comfort' });
  await addPhoto(db, owner, car.id, 0, await jpeg());
  await expect(markReady(db, { member: { id: 'x' } } as unknown as Staff, car.id)).rejects.toMatchObject({ code: 'photos_missing' });
});
