import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { safeReturnTo, withOutcome } from '@/lib/return-to';
import { postMessage } from '@/server/chat';
import { getDb } from '@/server/db';
import { partnerCar, partnerMember, provider, user, userDevice } from '@/server/db/schema';
import { deleteAccount } from '@/server/me';
import { settlePayment, startPayment } from '@/server/payments';
import { linkDriver } from '@/server/partner/driver';
import { addCar, addDriver } from '@/server/partner/fleet';
import { assignRide, moveRide } from '@/server/partner/ride';
import { sendOffer, type Partner } from '@/server/partner/service';
import { addDevice, DeviceInput, listDevices, pushLog, removeDevice } from '@/server/push';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// App phones and push notices (ADR 0043), on an in-memory database of its own; and the payment page's way back to the app.
test('phones get notices for ride steps and chat, only the person’s own phones are listed or removed, and the payment page returns only to the app', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'in-process: one run is enough');
  delete process.env.DATABASE_URL;
  delete process.env.PUSH_PROVIDER;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;

  // Where the payment page may send people back: the apps, or a path on this site. Never another site.
  expect(safeReturnTo('ride2room://trip/abc')).toBe('ride2room://trip/abc');
  expect(safeReturnTo('ride2room-driver://rides')).toBe('ride2room-driver://rides');
  expect(safeReturnTo('/account#trips')).toBe('/account#trips');
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'ride2room://x"><script>', null, ''])
    expect(safeReturnTo(bad)).toBeNull();
  expect(withOutcome('ride2room://trip/abc', 'p1', 'paid')).toBe('ride2room://trip/abc?payment=p1&status=paid');
  expect(withOutcome('/account#trips', 'p1', 'failed')).toBe('/account?payment=p1&status=failed#trips');

  const person = async (id: string) => {
    await db.insert(user).values({ id, name: id, email: `${id}@dev.example`, emailVerified: true });
    return { id, email: `${id}@dev.example` };
  };
  const rider = await person(`rider-${tag}`);
  const other = await person(`other-${tag}`);
  const driverU = await person(`drv-${tag}`);
  const tok = (x: string) => `ExponentPushToken[${x}-${tag}`.replace(/[^A-Za-z0-9_\[-]/g, '') + ']';

  expect(DeviceInput.safeParse({ token: 'not a token', platform: 'ios' }).success).toBe(false);
  const a = await addDevice(db, rider.id, { token: tok('aaaaaaaaaa'), platform: 'ios' });
  await addDevice(db, rider.id, { token: tok('aaaaaaaaaa'), platform: 'ios' }); // the same phone again: one row
  expect((await listDevices(db, rider.id)).devices).toHaveLength(1);
  expect((await listDevices(db, other.id)).devices).toHaveLength(0);
  await expect(removeDevice(db, other.id, a.device.id)).rejects.toMatchObject({ status: 404 });
  // Someone else signs in on that phone: it moves to them.
  await addDevice(db, other.id, { token: tok('aaaaaaaaaa'), platform: 'ios' });
  expect((await listDevices(db, rider.id)).devices).toHaveLength(0);
  await addDevice(db, rider.id, { token: tok('bbbbbbbbbb'), platform: 'android' });
  await addDevice(db, driverU.id, { token: tok('cccccccccc'), platform: 'android' });

  // A paid ride, a linked driver; steps and chat send notices to the right phones, with no words from the chat.
  await db.insert(provider).values({ id: `dev-co-${tag}`, name: 'Dev (sample)', service: 'transfer', sample: true });
  const co = (await db.select().from(provider).where(eq(provider.id, `dev-co-${tag}`)))[0]!;
  const owner = await person(`own-${tag}`);
  await db.insert(partnerMember).values([
    { id: `m-own-${tag}`, providerId: co.id, email: owner.email, role: 'owner', name: 'Owner', addedBy: 'system' },
    { id: `m-drv-${tag}`, providerId: co.id, email: driverU.email, role: 'driver', name: 'Elvin', addedBy: 'system' },
  ]);
  const p: Partner = { userId: owner.id, email: owner.email, role: 'owner', company: co, memberId: `m-own-${tag}` };
  const req = await createRequest(db, rider.id, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 2 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 }));
  const of = await sendOffer(db, p, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
  const held = await holdOffer(db, rider.id, of.id, { passengerName: 'Sam Lee', passengerPhone: '+44 7700 900123' });
  await settlePayment(db, (await startPayment(db, rider.id, held.id, `k-${tag}`)).id, 'succeeded');
  const car = await addCar(db, p, { model: 'Toyota Camry', plate: '99-CD-518', year: 2022, car: 'sedan', level: 'comfort' });
  await db.update(partnerCar).set({ status: 'ready' }).where(eq(partnerCar.id, car.id));
  const elvin = await addDriver(db, p, { name: 'Elvin Mammadov', about: '' });
  await linkDriver(db, p, elvin.id, { memberId: `m-drv-${tag}` });
  const riderPhone = (await listDevices(db, rider.id)).devices[0]!.id;
  const driverPhone = (await listDevices(db, driverU.id)).devices[0]!.id;
  const before = pushLog.length;
  await assignRide(db, p, held.id, { carId: car.id, driverId: elvin.id });
  await moveRide(db, p, held.id, { step: 'on_way' });
  await postMessage(db, rider, held.id, { text: 'I am at exit 2' });
  await postMessage(db, driverU, held.id, { text: 'Coming' });
  const sent = pushLog.slice(before);
  expect(sent.filter((x) => x.to.includes(riderPhone)).map((x) => x.notice.title)).toEqual(['Your ride', 'Your ride', 'New message about your ride']);
  expect(sent.filter((x) => x.to.includes(driverPhone)).map((x) => x.notice.title)).toEqual(['New message from your traveller']);
  expect(JSON.stringify(sent)).not.toContain('exit 2');
  expect(sent.some((x) => x.to.includes(a.device.id))).toBe(false); // the phone that moved to someone else

  // Deleting the account stops the notices.
  await deleteAccount(db, rider.id);
  expect((await db.select().from(userDevice).where(eq(userDevice.userId, rider.id))).every((d) => d.removedAt)).toBe(true);
});
