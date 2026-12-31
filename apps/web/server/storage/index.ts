import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { storedFile } from '../db/schema';
import { ApiError } from '../errors';

/*
 * Where photos and papers are kept (ADR 0019). One small interface, so the place can change without touching the
 * pages: today the stand-in keeps the bytes in the database (fine for tests and a few hundred photos); once Del opens
 * the storage account (Cloudflare R2, ADR 0001), an R2 adapter takes its place with STORAGE=r2 and its keys.
 * Files are never public: the server checks who asks, then streams them.
 */
export type StoredFile = { bytes: Uint8Array; type: string };

export interface FileStore {
  readonly name: string;
  put(key: string, file: StoredFile): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  remove(key: string): Promise<void>;
}

/** The stand-in: bytes in the database. */
export function databaseStore(db: Db): FileStore {
  return {
    name: 'database',
    async put(key, f) {
      await db.insert(storedFile).values({ key, type: f.type, size: f.bytes.byteLength, bytes: f.bytes }).onConflictDoNothing();
    },
    async get(key) {
      const [r] = await db.select().from(storedFile).where(eq(storedFile.key, key));
      return r ? { bytes: r.bytes, type: r.type } : null;
    },
    async remove(key) {
      await db.delete(storedFile).where(eq(storedFile.key, key));
    },
  };
}

export function fileStore(db: Db): FileStore {
  const which = process.env.STORAGE ?? 'database';
  if (which === 'database') return databaseStore(db);
  // R2 needs an account and keys from Del (keys-needed.md); until then a wrong setting fails loudly, not silently.
  throw new ApiError(503, 'storage_not_ready', `File storage "${which}" is not set up yet.`);
}
