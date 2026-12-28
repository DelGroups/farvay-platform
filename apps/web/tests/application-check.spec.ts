import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { partnerApplication, user } from '@/server/db/schema';
import { applyAsPartner, confirmApplicationEmail, disownApplication, myWaitingApplications } from '@/server/partner/service';

// Runs the server code directly on an in-memory database: the test web server cannot switch sample codes off mid-run.
// A check made while sample codes were on (123456 proves nothing) must be made again once real codes are on.
test('a confirmation made with the sample code is made again when real codes are on', async ({}, info) => {
  const saved = { ...process.env };
  try {
    delete process.env.DATABASE_URL;
    const db = await getDb();
    const id = `u-${info.project.name}-${Date.now()}`;
    const email = `${id}@demo-partner.example`;
    await db.insert(user).values({ id, name: 'Applicant', email, emailVerified: true });
    const me = { id, email };
    const check = async (appId: string) => (await db.select().from(partnerApplication).where(eq(partnerApplication.id, appId)))[0]?.emailCheck;

    // Sample codes on.
    process.env.SANDBOX_CODES = '1';
    const one = await applyAsPartner(db, { service: 'transfer', company: 'Sample Era Cars', email }, null);
    const two = await applyAsPartner(db, { service: 'transfer', company: 'Sample Era Vans', email }, null);
    expect((await myWaitingApplications(db, me)).applications.map((a) => a.id).sort()).toEqual([one.id, two.id].sort());
    expect(await confirmApplicationEmail(db, one.id, me)).toMatchObject({ emailChecked: true });
    expect(await confirmApplicationEmail(db, two.id, me)).toMatchObject({ emailChecked: true });
    expect(await check(one.id)).toBe('sample_code');
    expect(await check(two.id)).toBe('sample_code');
    expect((await myWaitingApplications(db, me)).applications).toEqual([]);

    // Real codes on: both wait for a real check again; once is enough.
    delete process.env.SANDBOX_CODES;
    process.env.EMAIL_API_KEY = 'test-only-not-a-key';
    expect((await myWaitingApplications(db, me)).applications).toHaveLength(2);
    expect(await confirmApplicationEmail(db, one.id, me)).toMatchObject({ emailChecked: true });
    expect(await check(one.id)).toBe('code');
    // "Not me" closes the other one for good.
    expect(await disownApplication(db, two.id, me)).toEqual({ id: two.id, status: 'withdrawn' });
    expect((await myWaitingApplications(db, me)).applications).toEqual([]);
    await expect(disownApplication(db, two.id, me)).rejects.toMatchObject({ status: 404 });

    // Someone else signed in confirms nothing.
    await expect(confirmApplicationEmail(db, one.id, { id: 'nobody', email: 'x@demo-partner.example' })).rejects.toMatchObject({ status: 404 });
    const three = await applyAsPartner(db, { service: 'ticket', company: 'Third Tickets', email }, null);
    await expect(disownApplication(db, three.id, { id: 'nobody', email: 'x@demo-partner.example' })).rejects.toMatchObject({ status: 404 });
  } finally {
    process.env = saved;
  }
});
