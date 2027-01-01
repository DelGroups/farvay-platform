import { cityDay } from '@/lib/destinations';
import { countDistinct, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db';
import { assistantUse, knowledgeNote, supportCase } from '../db/schema';
import { readerInUse } from '../assistant/read';
import { getSetting } from '../settings';

/**
 * The admin "AI agents" page from what really runs (ADR 0054): Chista's reader (the written-rules stand-in, or Claude
 * when its key is set), how much she read today and yesterday, the daily limits from the settings, and the notes she
 * may use. The support agent and the ride watcher are not built yet, so the page says every case comes to a person.
 * assistant_use keeps only two days (ADR 0022), so there is no longer history and no cost in dollars here yet.
 */
export async function agentsNow(db: Db, now = new Date()) {
  const today = cityDay(null, now);
  const yesterday = cityDay(null, new Date(now.getTime() - 864e5));
  const use = await db
    .select({
      day: assistantUse.day,
      reads: sql<number>`coalesce(sum(${assistantUse.reads}), 0)::int`,
      paid: sql<number>`coalesce(sum(${assistantUse.paid}), 0)::int`,
      people: countDistinct(assistantUse.who),
    })
    .from(assistantUse)
    .where(inArray(assistantUse.day, [today, yesterday]))
    .groupBy(assistantUse.day);
  const of = (d: string) => {
    const u = use.find((x) => x.day === d);
    return { reads: u?.reads ?? 0, paid: u?.paid ?? 0, people: Number(u?.people ?? 0) };
  };
  const [readsPerDay, paidPerDay, paidPerDayAll] = await Promise.all([
    getSetting<number>(db, 'assistant.reads_per_day'),
    getSetting<number>(db, 'assistant.paid_per_day'),
    getSetting<number>(db, 'assistant.paid_per_day_all'),
  ]);
  const notes = (await db.select({ n: countDistinct(knowledgeNote.slug) }).from(knowledgeNote))[0]!.n;
  const open = (await db.select({ n: sql<number>`count(*)::int` }).from(supportCase).where(eq(supportCase.status, 'open')))[0]!.n;
  return {
    chista: {
      reader: readerInUse(),
      today: of(today),
      yesterday: of(yesterday),
      limits: { readsPerDay, paidPerDay, paidPerDayAll },
      notes: Number(notes),
    },
    support: { built: false, casesOpen: open },
    watcher: { built: false },
  };
}
