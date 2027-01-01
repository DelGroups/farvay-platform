import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { event, partnerDriver, partnerMember, provider, user } from '@/server/db/schema';
import { addDriver } from '@/server/partner/fleet';
import { partnerOf, type Partner } from '@/server/partner/service';
import { invite, removeMember, teamOf } from '@/server/partner/team';

// The company's own team, on an in-memory database of its own: only an owner invites and takes people off; a driver sees
// no one; an email works for one company only and the answer never says which; a removed person no longer gets in.
test('an owner keeps the team, and a removed person no longer gets in', async ({}, info) => {
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `${info.project.name}-${Date.now()}`;
  const mk = async (id: string) => {
    await db.insert(provider).values({ id, name: `${id} (sample)`, service: 'transfer', sample: true });
    return (await db.select().from(provider).where(eq(provider.id, id)))[0]!;
  };
  const a = await mk(`team-a-${tag}`);
  const b = await mk(`team-b-${tag}`);
  const ownerEmail = `boss-${tag}@team.example`;
  await db.insert(partnerMember).values({ id: `m-${tag}`, providerId: a.id, email: ownerEmail, role: 'owner', name: 'Kamran', addedBy: 'system' });
  const owner: Partner = { userId: `u-${tag}`, email: ownerEmail, role: 'owner', company: a };
  const otherOwner: Partner = { userId: `ub-${tag}`, email: `b-${tag}@team.example`, role: 'owner', company: b };

  const driverEmail = `driver-${tag}@team.example`;
  await expect(invite(db, { ...owner, role: 'staff' }, { name: 'Elvin', email: driverEmail, role: 'driver' })).rejects.toMatchObject({ status: 403 });
  const d = await invite(db, owner, { name: 'Elvin', email: driverEmail.toUpperCase(), role: 'driver' });
  expect(d).toMatchObject({ email: driverEmail, role: 'driver', name: 'Elvin' });
  // Inviting a driver lists them as a driver with their own sign-in; a listed driver of the same name gets the sign-in.
  const drivers = () => db.select().from(partnerDriver).where(eq(partnerDriver.providerId, a.id));
  expect((await drivers()).map((x) => [x.name, x.memberId])).toEqual([['Elvin', d.id]]);
  const nigar = await addDriver(db, owner, { name: 'Nigar Aliyeva', about: '' });
  const n = await invite(db, owner, { name: 'nigar aliyeva', email: `nigar-${tag}@team.example`, role: 'driver' });
  expect((await drivers()).find((x) => x.id === nigar.id)!.memberId).toBe(n.id);
  expect((await drivers()).length).toBe(2);
  // Two listed drivers with one name: no guess, the new sign-in gets a row of its own.
  await addDriver(db, owner, { name: 'Rauf', about: 'white Camry' });
  await addDriver(db, owner, { name: 'Rauf', about: 'black Prius' });
  const rauf = await invite(db, owner, { name: 'Rauf', email: `rauf-${tag}@team.example`, role: 'driver' });
  const raufs = (await drivers()).filter((x) => x.name === 'Rauf');
  expect(raufs.length).toBe(3);
  expect(raufs.filter((x) => x.memberId === rauf.id).map((x) => x.about)).toEqual(['']);
  await removeMember(db, owner, rauf.id);
  await removeMember(db, owner, n.id);
  expect((await drivers()).find((x) => x.id === nigar.id)!.memberId).toBeNull(); // still listed, sign-in gone
  await expect(invite(db, owner, { name: 'Elvin', email: driverEmail, role: 'staff' })).rejects.toMatchObject({ code: 'already_on_team' });
  await expect(invite(db, otherOwner, { name: 'Elvin', email: driverEmail, role: 'driver' })).rejects.toMatchObject({ status: 409, code: 'email_not_free' });

  // Owners and dispatchers see the team; a driver and another company do not.
  expect((await teamOf(db, owner)).map((m) => m.role)).toEqual(['owner', 'driver']);
  expect((await teamOf(db, { ...owner, role: 'staff' })).length).toBe(2);
  await expect(teamOf(db, { ...owner, role: 'driver' })).rejects.toMatchObject({ status: 403 });
  expect(await teamOf(db, otherOwner)).toEqual([]);
  await expect(removeMember(db, otherOwner, d.id)).rejects.toMatchObject({ status: 404 });

  // The invited person signs in and is on the company; once removed, they are not.
  const uid = `ud-${tag}`;
  await db.insert(user).values({ id: uid, name: 'Elvin', email: driverEmail, emailVerified: true });
  expect(await partnerOf(db, { id: uid, email: driverEmail })).toMatchObject({ role: 'driver', company: { id: a.id } });
  await expect(removeMember(db, owner, `m-${tag}`)).rejects.toMatchObject({ code: 'cannot_remove_yourself' });
  await removeMember(db, owner, d.id);
  await expect(partnerOf(db, { id: uid, email: driverEmail })).rejects.toMatchObject({ status: 403 });
  expect((await teamOf(db, owner)).map((m) => m.role)).toEqual(['owner']);
  // The email is free again, and the history stays.
  expect(await invite(db, otherOwner, { name: 'Elvin', email: driverEmail, role: 'driver' })).toMatchObject({ role: 'driver' });
  expect((await db.select().from(event).where(eq(event.entityId, d.id))).map((e) => e.type)).toEqual(['member.invited', 'member.removed']);

  // A company keeps at least one owner.
  const second = await invite(db, owner, { name: 'Leyla', email: `leyla-${tag}@team.example`, role: 'owner' });
  const leyla: Partner = { ...owner, userId: `ul-${tag}`, email: second.email };
  await removeMember(db, leyla, `m-${tag}`);
  await expect(removeMember(db, leyla, second.id)).rejects.toMatchObject({ code: 'cannot_remove_yourself' });

  // On the live site (no sample codes) a sample company's team is fixed.
  const keep = { s: process.env.SANDBOX_CODES, k: process.env.EMAIL_API_KEY };
  process.env.SANDBOX_CODES = '0';
  process.env.EMAIL_API_KEY = 'test-only-not-a-key';
  try {
    await expect(invite(db, leyla, { name: 'X', email: `x-${tag}@team.example`, role: 'driver' })).rejects.toMatchObject({ status: 403, code: 'sample_team_fixed' });
  } finally {
    if (keep.s === undefined) delete process.env.SANDBOX_CODES;
    else process.env.SANDBOX_CODES = keep.s;
    if (keep.k === undefined) delete process.env.EMAIL_API_KEY;
    else process.env.EMAIL_API_KEY = keep.k;
  }
});
