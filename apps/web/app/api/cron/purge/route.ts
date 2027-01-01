import { timingSafeEqual } from 'node:crypto';
import { getDb } from '@/server/db';
import { json } from '@/server/http';
import { purgeDeleted } from '@/server/me';
import { sweepPositions } from '@/server/partner/position';
import { sweepAssistantUse } from '@/server/assistant/read';
import { sweepSharedCars } from '@/server/community/sharing-book';

// Daily job: wipes accounts deleted more than 30 days ago, drivers' positions left over an hour, and Chista's counts older than two days. Any scheduler can call it (Vercel Cron now, cron on our own
// server later) with `Authorization: Bearer <CRON_SECRET>`. Without CRON_SECRET set, it does nothing.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const got = request.headers.get('authorization') ?? '';
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return json({ error: { code: 'not_found', message: 'Not found.' } }, 404);
  const db = await getDb();
  return json({ ...(await purgeDeleted(db)), oldPositions: await sweepPositions(db), oldAssistantCounts: await sweepAssistantUse(db), sharedCars: await sweepSharedCars(db) });
}
