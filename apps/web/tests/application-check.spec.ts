import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { partnerApplication, user } from '@/server/db/schema';
import { applyAsPartner, confirmApplicationEmail, confirmMyApplications } from '@/server/partner/service';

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
    expect(await confirmApplicationEmail(db, one.id, me)).toMatchObject({ emailChecked: true });
    expect(await confirmMyApplications(db, me)).toEqual({ confirmed: 1 });
    expect(await check(one.id)).toBe('sample_code');
    expect(await check(two.id)).toBe('sample_code');
    expect(await confirmMyApplications(db, me)).toEqual({ confirmed: 0 });

    // Real codes on: signing in again turns both into real checks; once is enough.
    delete process.env.SANDBOX_CODES;
    process.env.EMAIL_API_KEY = 'test-only-not-a-key';
    expect(await confirmApplicationEmail(db, one.id, me)).toMatchObject({ emailChecked: true });
    expect(await check(one.id)).toBe('code');
    expect(await confirmMyApplications(db, me)).toEqual({ confirmed: 1 });
    expect(await check(two.id)).toBe('code');
    expect(await confirmMyApplications(db, me)).toEqual({ confirmed: 0 });

    // Someone else signed in confirms nothing.
    await expect(confirmApplicationEmail(db, one.id, { id: 'nobody', email: 'x@demo-partner.example' })).rejects.toMatchObject({ status: 404 });
  } finally {
    process.env = saved;
  }
});
