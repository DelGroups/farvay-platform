import path from 'node:path';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as schema from './schema';

/**
 * One database for the whole app.
 * - DATABASE_URL set (Vercel, our own server): plain Postgres (Neon now, our own server later).
 * - Not set (local development and tests): an in-memory Postgres (PGlite), filled with sample data.
 */
type PgDb = ReturnType<typeof drizzlePg<typeof schema>>;
export type Db = PgDb;

const migrationsFolder = path.join(process.cwd(), 'server/db/migrations');

const g = globalThis as unknown as { __farvayDb?: Promise<Db> };

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL) || process.env.NODE_ENV !== 'production' || process.env.FARVAY_MEMORY_DB === '1';
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    // prepare: false works through connection poolers (Neon's pooled address, PgBouncer).
    const client = postgres(url, { max: 5, prepare: false });
    const db = drizzlePg(client, { schema });
    // Previews share the live database for now (Vercel sets one DATABASE_URL for both): a preview never changes its
    // tables or seeds it, unless MIGRATE_ON_START=1 is set for a preview that has a database of its own.
    const preview = process.env.VERCEL_ENV === 'preview' && process.env.MIGRATE_ON_START !== '1';
    if (preview) return db;
    if (process.env.MIGRATE_ON_START !== '0') {
      // Tables are created or updated on first use. A direct (unpooled) address is better for this when there is one.
      const direct = process.env.DATABASE_URL_UNPOOLED;
      const mClient = direct ? postgres(direct, { max: 1, prepare: false }) : client;
      const mDb = drizzlePg(mClient, { schema });
      try {
        await migratePg(mDb, { migrationsFolder });
      } catch (e) {
        // After a deploy several servers can start at once and update the tables together. Each update runs in one
        // transaction, so the one that loses is rolled back whole ("already exists"); by now the winner has recorded it,
        // so a second run finds nothing left to do. Any other error stays an error.
        if (!alreadyThere(e)) throw e;
        await new Promise((r) => setTimeout(r, 500));
        await migratePg(mDb, { migrationsFolder });
      } finally {
        if (direct) await mClient.end();
      }
    }
    // Default settings and, until launch, the sample companies. Never overwrites what is already there.
    const { seedSamples } = await import('./seed');
    await seedSamples(db, { companies: process.env.SAMPLE_DATA !== '0' });
    return db;
  }
  if (!hasDatabase()) throw new DatabaseMissing();
  // PGlite speaks the same SQL; the drizzle API is the same, so it is typed as the Postgres one.
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder });
  const { seedSamples } = await import('./seed');
  await seedSamples(db as unknown as Db);
  return db as unknown as Db;
}

/** Postgres "duplicate column / table / object" codes, anywhere in the error's cause chain. */
function alreadyThere(e: unknown): boolean {
  for (let x = e as { code?: string; cause?: unknown } | undefined, i = 0; x && i < 5; x = x.cause as typeof x, i++)
    if (x.code === '42701' || x.code === '42P07' || x.code === '42710') return true;
  return false;
}

export class DatabaseMissing extends Error {
  constructor() {
    super('No database is connected (DATABASE_URL is not set).');
  }
}

export function getDb(): Promise<Db> {
  g.__farvayDb ??= open().catch((e) => {
    g.__farvayDb = undefined;
    throw e;
  });
  return g.__farvayDb;
}

export { schema };
