import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { listMessages, partnerChats, postMessage } from '@/server/chat';
import { getDb } from '@/server/db';
import { bookingMessage, partnerCar, partnerMember, provider, ride, user } from '@/server/db/schema';
import { exportData } from '@/server/me';
import { settlePayment, startPayment } from '@/server/payments';
import { driverRides, linkDriver } from '@/server/partner/driver';
import { addCar, addDriver } from '@/server/partner/fleet';
import { sendPosition } from '@/server/partner/position';
import { assignRide, moveRide } from '@/server/partner/ride';
import { sendOffer, type Partner } from '@/server/partner/service';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// Ride chat and the driver's own sign-in (ADR 0042), on an in-memory database of its own.
test('the traveller and the driver chat about a paid ride, and a driver sign-in sees and moves only their own rides', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'in-process: one run is enough');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const co = await mk(`chat-a-${tag}`);
  const co2 = await mk(`chat-b-${tag}`);
  const person = async (id: string) => {
    await db.insert(user).values({ id, name: id, email: `${id}@chat.example`, emailVerified: true });
    return { id, email: `${id}@chat.example` };
  };
  const owner = await person(`own-${tag}`);
  const elvinU = await person(`elvin-${tag}`);
  const nigarU = await person(`nigar-${tag}`);
  const otherOwner = await person(`oth-${tag}`);
  const rider = await person(`rider-${tag}`);
  const stranger = await person(`str-${tag}`);
  const member = async (u: { email: string }, providerId: string, role: string) => {
    const id = `m-${u.email}`;
    await db.insert(partnerMember).values({ id, providerId, email: u.email, role, name: u.email, addedBy: 'system' });
    return id;
  };
  await member(owner, co.id, 'owner');
  const elvinM = await member(elvinU, co.id, 'driver');
  const nigarM = await member(nigarU, co.id, 'driver');
  await member(otherOwner, co2.id, 'owner');
  const p: Partner = { userId: owner.id, email: owner.email, role: 'owner', company: co };
  const elvinP: Partner = { userId: elvinU.id, email: elvinU.email, role: 'driver', company: co, memberId: elvinM };
  const nigarP: Partner = { userId: nigarU.id, email: nigarU.email, role: 'driver', company: co, memberId: nigarM };

  // A paid ride given to Elvin and the Camry.
  const at = Date.now() + 2 * 864e5;
  const req = await createRequest(db, rider.id, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(at).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const of = await sendOffer(db, p, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
  const held = await holdOffer(db, rider.id, of.id, { passengerName: 'Sam Lee', passengerPhone: '+44 7700 900123' });

  // Before payment, nobody can write.
  await expect(postMessage(db, rider, held.id, { text: 'Hello' })).rejects.toMatchObject({ code: 'chat_closed' });
  await settlePayment(db, (await startPayment(db, rider.id, held.id, `k-${tag}`)).id, 'succeeded');
  const camry = await addCar(db, p, { model: 'Toyota Camry, white', plate: '99-CD-518', year: 2022, car: 'sedan', level: 'comfort' });
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, camry.id));
  const elvin = await addDriver(db, p, { name: 'Elvin Mammadov', about: '' });
  const nigar = await addDriver(db, p, { name: 'Nigar Aliyeva', about: '' });
  await assignRide(db, p, held.id, { carId: camry.id, driverId: elvin.id });

  // Linking: owner or office only, a driver-role member of this company, one driver per sign-in.
  await expect(driverRides(db, elvinP)).rejects.toMatchObject({ code: 'no_driver_profile' });
  await expect(linkDriver(db, elvinP, elvin.id, { memberId: elvinM })).rejects.toMatchObject({ status: 403 });
  await expect(linkDriver(db, p, elvin.id, { memberId: `m-${owner.email}` })).rejects.toMatchObject({ code: 'not_a_driver' });
  await expect(linkDriver(db, { ...p, company: co2, userId: otherOwner.id }, elvin.id, { memberId: elvinM })).rejects.toMatchObject({ status: 404 });
  expect(await linkDriver(db, p, elvin.id, { memberId: elvinM })).toMatchObject({ id: elvin.id, memberId: elvinM });
  await expect(linkDriver(db, p, nigar.id, { memberId: elvinM })).rejects.toMatchObject({ code: 'member_linked' });
  await linkDriver(db, p, nigar.id, { memberId: nigarM });

  // Elvin sees his ride, with the first name only and never the code; Nigar sees nothing and can't move or share on it.
  const mine = await driverRides(db, elvinP);
  expect(mine.rides.map((r) => r.bookingId)).toEqual([held.id]);
  expect(mine.rides[0]).toMatchObject({ traveller: 'Sam', step: 'assigned', car: { plate: '99-CD-518' } });
  expect(JSON.stringify(mine)).not.toContain('7700');
  expect((await driverRides(db, nigarP)).rides).toEqual([]);
  await expect(driverRides(db, p)).rejects.toMatchObject({ code: 'drivers_only' });
  await expect(moveRide(db, nigarP, held.id, { step: 'on_way' })).rejects.toMatchObject({ status: 404 });
  expect(await moveRide(db, elvinP, held.id, { step: 'on_way' })).toMatchObject({ step: 'on_way' });
  await expect(sendPosition(db, nigarP, held.id, { lat: 40.4, lng: 49.86, accuracy: 10 })).rejects.toMatchObject({ status: 404 });
  expect(await sendPosition(db, elvinP, held.id, { lat: 40.4, lng: 49.86, accuracy: 10 })).toMatchObject({ kept: true });

  // The chat: the traveller, the office and the ride's driver; anyone else gets 404.
  const a = await postMessage(db, rider, held.id, { text: 'I am at exit 2 <b>hi</b>' });
  expect(a.message).toMatchObject({ from: 'traveller', text: 'I am at exit 2 <b>hi</b>' });
  expect((await postMessage(db, elvinU, held.id, { text: 'Coming, 5 minutes' })).message.from).toBe('driver');
  expect((await postMessage(db, owner, held.id, { text: 'Elvin is on the way' })).message.from).toBe('driver');
  // Numbers and emails are taken out (the chat is the way to reach each other).
  expect((await postMessage(db, elvinU, held.id, { text: 'Call me +994 50 123 45 67 or x@y.az' })).message.text).toBe('Call me [removed] or [removed]');
  for (const who of [stranger, nigarU, otherOwner]) {
    await expect(listMessages(db, who, held.id)).rejects.toMatchObject({ status: 404 });
    await expect(postMessage(db, who, held.id, { text: 'x' })).rejects.toMatchObject({ status: 404 });
  }
  const seen = await listMessages(db, rider, held.id);
  expect(seen.messages.map((m) => m.from)).toEqual(['traveller', 'driver', 'driver', 'driver']);
  expect(seen).toMatchObject({ you: 'traveller', open: true });

  // The panel's list: the office and Elvin see it; Nigar and the other company don't.
  const list = await partnerChats(db, p);
  expect(list[0]).toMatchObject({ id: held.id, who: 'Sam', un: 0 });
  expect(list[0]!.m.map((x) => x[0])).toEqual(['t', 'u', 'u', 'u']);
  expect((await partnerChats(db, elvinP)).map((c) => c.id)).toEqual([held.id]);
  expect(await partnerChats(db, nigarP)).toEqual([]);
  expect(await partnerChats(db, { ...p, company: co2, userId: otherOwner.id })).toEqual([]);

  // In the traveller's export; too many at once is refused.
  expect(((await exportData(db, rider.id)) as { chats: unknown[] }).chats).toHaveLength(4);
  for (let i = 0; i < 19; i++) await postMessage(db, rider, held.id, { text: `m${i}` });
  await expect(postMessage(db, rider, held.id, { text: 'one more' })).rejects.toMatchObject({ status: 429 });

  // Two hours after the ride is done the chat closes for writing, and stays readable.
  for (const step of ['arrived'] as const) await moveRide(db, elvinP, held.id, { step });
  const { pin } = (await db.select({ pin: ride.pin }).from(ride).where(eq(ride.bookingId, held.id)))[0]!;
  await moveRide(db, elvinP, held.id, { step: 'on_board', pin });
  await moveRide(db, elvinP, held.id, { step: 'done' });
  await postMessage(db, elvinU, held.id, { text: 'Thanks!' });
  const later = new Date(Date.now() + 3 * 3600e3);
  await expect(postMessage(db, rider, held.id, { text: 'Forgot my hat' }, later)).rejects.toMatchObject({ code: 'chat_closed' });
  expect((await listMessages(db, rider, held.id, later)).open).toBe(false);
  expect(await db.select().from(bookingMessage).where(eq(bookingMessage.bookingId, held.id))).toHaveLength(24);
});
