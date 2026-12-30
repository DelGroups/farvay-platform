import { expect, test } from '@playwright/test';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { event, partnerMember } from '@/server/db/schema';
import { seedSamples } from '@/server/db/seed';

// A demo login taken out of PARTNER_DEMO_EMAIL stops opening the sample company's panel at the next start.
test('a demo login removed from the setting is taken off the team', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'one run is enough');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const keep = process.env.PARTNER_DEMO_EMAIL;
  try {
    // The configured test logins stay in the list, so other tests in this worker keep their sample owners.
    const base = keep ? `${keep},` : '';
    process.env.PARTNER_DEMO_EMAIL = `${base}old@retired-demo.example,stay@retired-demo.example`;
    await seedSamples(db);
    process.env.PARTNER_DEMO_EMAIL = `${base}stay@retired-demo.example,new@retired-demo.example`;
    await seedSamples(db);
    const active = await db
      .select({ email: partnerMember.email })
      .from(partnerMember)
      .where(and(eq(partnerMember.providerId, 'demo-partner'), isNull(partnerMember.removedAt)));
    const emails = active.map((m) => m.email);
    expect(emails).toContain('stay@retired-demo.example');
    expect(emails).toContain('new@retired-demo.example');
    expect(emails).not.toContain('old@retired-demo.example');
    const ev = await db.select().from(event).where(eq(event.entityId, 'demo-partner-old@retired-demo.example'));
    expect(ev.map((e) => e.type)).toContain('member.removed');
  } finally {
    if (keep === undefined) delete process.env.PARTNER_DEMO_EMAIL;
    else process.env.PARTNER_DEMO_EMAIL = keep;
  }
});
