import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import type { Staff } from '@/server/admin/access';
import { getDb } from '@/server/db';
import { offer, provider, user } from '@/server/db/schema';
import { addCar } from '@/server/partner/fleet';
import { addPhoto, askAgain, markReady, offerPhotoFile } from '@/server/partner/photos';
import { sendOffer, type Partner } from '@/server/partner/service';
import { createRequest, listOffers, RequestInput } from '@/server/transfers/service';

// The car behind an offer (ADR 0048), on an in-memory database: a company names one of its listed cars, and the
// traveller whose request it answers sees that car's checked outside and inside photos, never its papers, and nobody
// else gets them.
test.skip(({ isMobile }) => isMobile, 'server rules: one size is enough');

const jpeg = () =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 60, g: 60, b: 60 } } })
    .jpeg()
    .toBuffer()
    .then((b) => new Uint8Array(b));

test('an offer shows its listed car’s checked photos to the traveller it answers only', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const a = await mk(`oc-a-${tag}`);
  const b = await mk(`oc-b-${tag}`);
  const owner: Partner = { userId: `oa-${tag}`, email: `oa-${tag}@photo.example`, role: 'owner', company: a };
  const other: Partner = { userId: `ob-${tag}`, email: `ob-${tag}@photo.example`, role: 'owner', company: b };
  const staff = { member: { id: `m-${tag}` } } as unknown as Staff;
  const rider = `or-${tag}`;
  const stranger = `os-${tag}`;
  for (const id of [rider, stranger]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const ask = () =>
    createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 3 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 1 }));

  const car = await addCar(db, owner, { model: 'Kia K5, grey', plate: `90-OC-${Date.now() % 1000}`, year: 2023, car: 'sedan', level: 'comfort' });
  const sent = [];
  for (const shot of [0, 1, 2, 3, 4, 5, 6, 7, 9]) sent.push(await addPhoto(db, owner, car.id, shot, await jpeg()));

  // Another company's car, a removed one, or the wrong type cannot be named.
  const r1 = await ask();
  await expect(sendOffer(db, other, r1.id, { total: 30, carModel: 'x', carYear: 2023, carId: car.id, payOnSite: false })).rejects.toMatchObject({ status: 404 });
  const van = await addCar(db, owner, { model: 'Mercedes Vito', plate: `90-OV-${Date.now() % 1000}`, year: 2023, car: 'van', level: 'comfort' });
  await expect(sendOffer(db, owner, r1.id, { total: 30, carModel: 'x', carYear: 2023, carId: van.id, payOnSite: false })).rejects.toMatchObject({ code: 'car_type_differs' });
  const cheap = await addCar(db, owner, { model: 'Hyundai Accent', plate: `90-OE-${Date.now() % 1000}`, year: 2023, car: 'sedan', level: 'economy' });
  await expect(sendOffer(db, owner, r1.id, { total: 30, carModel: 'x', carYear: 2023, carId: cheap.id, payOnSite: false })).rejects.toMatchObject({ code: 'car_level_differs' });

  // The car's own model and year go on the offer; before the team's check, no photo shows.
  const o = await sendOffer(db, owner, r1.id, { total: 30, carModel: 'Anything', carYear: 2021, carId: car.id, payOnSite: false });
  const row = (await db.select().from(offer).where(eq(offer.id, o.id)))[0]!;
  // On a shared database other tests' companies may answer too (automatic prices): look at this company's offer.
  const mine = async () => (await listOffers(db, rider, r1.id)).offers.find((x: { id: string }) => x.id === o.id)!;
  expect(row).toMatchObject({ carId: car.id, carModel: 'Kia K5', carYear: 2023 });
  expect((await mine()).car).toEqual({ model: 'Kia K5', year: 2023, photos: [] });

  // Checked and ready: the side and the seats, in shot order; never a shot with the plate, the charger or the papers.
  await markReady(db, staff, car.id);
  const photos = (await mine()).car.photos;
  expect(photos.map((p) => p.name)).toEqual(['Whole side', 'Front seats', 'Back seat']);
  expect(photos[0]!.url).toMatch(new RegExp(`^/api/v1/transfers/offers/${o.id}/photos/[\\w-]+$`));
  const first = photos[0]!.url.split('/').pop()!;
  expect((await offerPhotoFile(db, rider, o.id, first)).type).toBe('image/webp');
  await expect(offerPhotoFile(db, stranger, o.id, first)).rejects.toMatchObject({ status: 404 });
  const papers = sent.find((x) => x.shot === 9)!;
  await expect(offerPhotoFile(db, rider, o.id, papers.id)).rejects.toMatchObject({ status: 404 });
  const front = sent.find((x) => x.shot === 0)!; // shows the number plate
  await expect(offerPhotoFile(db, rider, o.id, front.id)).rejects.toMatchObject({ status: 404 });

  // A new photo that the team asks again for sends the car back to the check: no photo shows until it is ready again.
  const swap = await addPhoto(db, owner, car.id, 0, await jpeg());
  await askAgain(db, staff, car.id, swap.id, { note: 'Not the same car.' });
  expect((await mine()).car.photos).toEqual([]);
  await expect(offerPhotoFile(db, rider, o.id, first)).rejects.toMatchObject({ status: 404 });
});

test('an offer’s car photo needs the traveller’s sign-in', async ({ request }) => {
  expect((await request.get('/api/v1/transfers/offers/nope/photos/nope')).status()).toBe(401);
});
