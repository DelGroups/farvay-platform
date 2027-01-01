import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { approveApplication } from '@/server/admin/actions';
import type { Staff } from '@/server/admin/access';
import { getDb } from '@/server/db';
import { booking, event, partnerApplication, partnerMember, provider, setting, user } from '@/server/db/schema';
import { settlePayment, startPayment } from '@/server/payments';
import { referOf } from '@/server/partner/refer';
import { applyAsPartner, sendOffer, type Partner } from '@/server/partner/service';
import { createRequest, holdOffer, RequestInput } from '@/server/transfers/service';

// Invite links (ADR 0046), on an in-memory database of its own: a company's link brings another company in; after the
// new company's finished rides by enough different travellers, the inviting owner sees the reward. The real terms live
// only in the database; this test sets its own made-up ones (3 rides, 10%).
test('an invited company is linked on approval, and the reward shows once enough travellers finished rides', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string, name: string) => {
    await db.insert(provider).values({ id, name, service: 'transfer', sample: false });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const owner: Partner = { userId: `ro-${tag}`, email: `ro-${tag}@refer.example`, role: 'owner', company: await mk(`rf-a-${tag}`, 'Caspian Line') };
  await expect(referOf(db, { ...owner, role: 'staff' })).rejects.toMatchObject({ status: 403 });
  const page = await referOf(db, owner);
  expect(page.code).toMatch(/^CASPIANL\d\d$/);
  expect(page.link).toContain(`/partner?by=${page.code}`);
  expect(page.list).toEqual([]);
  expect((await referOf(db, owner)).code).toBe(page.code); // the same code every time
  expect(page.rule).toBeNull(); // no terms in the database: nothing is counted

  // A company applies with the code, proves its email, and the team lets it in.
  const email = `new-${tag}@refer.example`;
  const app = await applyAsPartner(db, { service: 'transfer', company: 'Shirvan Cars', email, referCode: page.code.toLowerCase() });
  await db.update(partnerApplication).set({ emailCheck: 'code' }).where(eq(partnerApplication.id, app.id));
  const st = { userId: `st-${tag}`, email: `st-${tag}@demo-admin.example`, role: 'owner', member: { id: `sm-${tag}`, sample: false } } as unknown as Staff;
  const { providerId } = await approveApplication(db, st, app.id);
  expect((await db.select().from(provider).where(eq(provider.id, providerId)))[0]!.referredBy).toBe(owner.company.id);
  expect((await db.select().from(event).where(eq(event.entityId, providerId))).map((e) => e.type)).toContain('referral.linked');
  expect((await referOf(db, owner)).list[0]).toEqual(['Shirvan Cars', 'Car company', 0, 0, 'wait', 'Reward terms coming soon']);
  const terms = async (rides: number, percent: number) => {
    for (const [key, value] of [['refer.rides', rides], ['refer.percent', percent]] as const)
      await db.insert(setting).values({ key, value }).onConflictDoUpdate({ target: setting.key, set: { value } });
  };
  await terms(3, 10);
  expect((await referOf(db, owner)).list[0]).toEqual(['Shirvan Cars', 'Car company', 0, 0, 'wait', 'No finished ride yet']);

  // Its rides: fewer than the terms = on the way; enough travellers = earned.
  const uid = `nu-${tag}`;
  await db.insert(user).values({ id: uid, name: 'New owner', email, emailVerified: true });
  const [m] = await db.select().from(partnerMember).where(eq(partnerMember.providerId, providerId));
  expect(m).toMatchObject({ email, role: 'owner' });
  const invited: Partner = { userId: uid, email, role: 'owner', company: (await db.select().from(provider).where(eq(provider.id, providerId)))[0]! };
  const ride = async (i: number, who = `rr-${tag}-${i}`) => {
    const rider = who;
    await db.insert(user).values({ id: rider, name: rider, email: `${rider}@example.com`, emailVerified: true }).onConflictDoNothing();
    const req = await createRequest(db, rider, RequestInput.parse({ from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + (2 + i) * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 1 }));
    const of = await sendOffer(db, invited, req.id, { total: 40, carModel: 'Toyota Camry', carYear: 2022, payOnSite: false });
    const b = await holdOffer(db, rider, of.id, { passengerName: 'Anna Weber', passengerPhone: '+994 50 123 45 67' });
    await settlePayment(db, (await startPayment(db, rider, b.id, `k-${tag}-${i}`)).id, 'succeeded');
    await db.update(booking).set({ status: 'completed' }).where(eq(booking.id, b.id));
  };
  await ride(0);
  // The same traveller again does not count twice.
  await ride(1, `rr-${tag}-0`);
  await ride(2);
  expect((await referOf(db, owner)).list[0]).toEqual(['Shirvan Cars', 'Car company', 2, 0, 'set', '2 of 3 rides done']);
  await ride(3);
  const done = await referOf(db, owner);
  // 10% of three rides of 40 AZN; the invited company's takings are never shown.
  expect(done.list[0]).toEqual(['Shirvan Cars', 'Car company', 3, 12, 'done', 'Earned 12 AZN, paid once payouts start']);
  expect(done.earned).toBe(12);

  // An unknown code, or a sample company's code on a real team, links nobody.
  const other = await applyAsPartner(db, { service: 'transfer', company: 'Lone Cars', email: `lone-${tag}@refer.example`, referCode: 'NOPE1234' });
  await db.update(partnerApplication).set({ emailCheck: 'code' }).where(eq(partnerApplication.id, other.id));
  const lone = await approveApplication(db, st, other.id);
  expect((await db.select().from(provider).where(eq(provider.id, lone.providerId)))[0]!.referredBy).toBeNull();

  // A company cannot invite itself: the inviter's own work-mail domain drops the link, with an event.
  await db.insert(partnerMember).values({ id: `pm-${tag}`, providerId: owner.company.id, email: `boss@caspian-${tag}.example`, role: 'owner', addedBy: 'test' });
  const selfApp = await applyAsPartner(db, { service: 'transfer', company: 'Caspian Two', email: `second@caspian-${tag}.example`, referCode: page.code });
  await db.update(partnerApplication).set({ emailCheck: 'code' }).where(eq(partnerApplication.id, selfApp.id));
  const two = await approveApplication(db, st, selfApp.id);
  expect((await db.select().from(provider).where(eq(provider.id, two.providerId)))[0]!.referredBy).toBeNull();
  expect((await db.select().from(event).where(eq(event.entityId, two.providerId))).map((e) => e.type)).toContain('referral.refused');
  await db.delete(setting).where(eq(setting.key, 'refer.rides'));
  await db.delete(setting).where(eq(setting.key, 'refer.percent'));
});

test('the invite page needs a company sign-in', async ({ request }) => {
  expect((await request.get('/api/v1/partner/refer')).status()).toBe(401);
});
