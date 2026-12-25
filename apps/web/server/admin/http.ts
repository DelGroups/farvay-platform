import { getAuth } from '../auth';
import { getDb, type Db } from '../db';
import { failure, json } from '../http';
import { requireStaff, type Need, type Staff } from './access';

export type SignedIn = { userId: string; session: { id: string; createdAt: Date } };

/** The signed-in session of this request (cookie or bearer), with its id and start. */
export async function signedIn(request: Request): Promise<SignedIn | null> {
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
  return s ? { userId: s.user.id, session: { id: s.session.id, createdAt: new Date(s.session.createdAt) } } : null;
}

const signInFirst = () =>
  json({ error: { code: 'sign_in_required', message: 'Sign in with your work email code first, then confirm on your device.' } }, 401);

/** Every admin call: signed in, on the team, device checked, session still open, the right role (ADR 0010). */
export async function adminApi(request: Request, need: Need, fn: (ctx: { db: Db; staff: Staff; request: Request }) => Promise<Response>) {
  try {
    const db = await getDb();
    const s = await signedIn(request);
    if (!s) return signInFirst();
    const staff = await requireStaff(db, s, need);
    return await fn({ db, staff, request });
  } catch (e) {
    return failure(e);
  }
}

/** Steps before the panel opens (device check, backup code): signed in with an email code is enough here. */
export async function signedInApi(request: Request, fn: (ctx: { db: Db; s: SignedIn; request: Request }) => Promise<Response>) {
  try {
    const db = await getDb();
    const s = await signedIn(request);
    if (!s) return signInFirst();
    return await fn({ db, s, request });
  } catch (e) {
    return failure(e);
  }
}
