import { eq } from 'drizzle-orm';
import type { Db } from './db';
import { setting } from './db/schema';
import { DEFAULT_SETTINGS } from './db/seed';

export async function getSetting<T>(db: Db, key: string): Promise<T> {
  const [row] = await db.select().from(setting).where(eq(setting.key, key));
  return (row?.value ?? DEFAULT_SETTINGS[key]) as T;
}
