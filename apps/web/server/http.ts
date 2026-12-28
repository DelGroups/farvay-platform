import { eq } from 'drizzle-orm';
import { ZodError, type ZodType } from 'zod';
import { currentUser } from './auth';
import { DatabaseMissing, getDb, type Db } from './db';
import { idempotency } from './db/schema';
import { ApiError } from './errors';

type Ctx = { db: Db; user: { id: string; email: string }; request: Request };

function errorBody(code: string, message: string, details?: unknown) {
  return { error: { code, message, ...(details ? { details } : {}) } };
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** Every API call goes through here: sign-in check, stable error codes, no stack traces to the outside. */
export async function api(request: Request, fn: (ctx: Ctx) => Promise<Response>): Promise<Response> {
  try {
    const db = await getDb();
    const user = await currentUser(request);
    if (!user)
      return json(
        errorBody('sign_in_required', 'Sign in with an email code first: POST /api/auth/email-otp/send-verification-otp, then /api/auth/sign-in/email-otp.'),
        401,
      );
    return await fn({ db, user, request });
  } catch (e) {
    return failure(e);
  }
}

/** Calls anyone may make without signing in (prices, hotels, availability): same error answers. */
export async function publicApi(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    return failure(e);
  }
}

export function failure(e: unknown): Response {
  if (e instanceof ApiError) return json(errorBody(e.code, e.message, e.details), e.status);
  if (e instanceof ZodError)
    return json(
      errorBody(
        'invalid_input',
        'Some fields need fixing.',
        e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      ),
      422,
    );
  if (e instanceof DatabaseMissing) return json(errorBody('service_unavailable', 'Booking is not open on this server yet.'), 503);
  console.error(e);
  return json(errorBody('server_error', 'Something went wrong on our side. Try again in a minute.'), 500);
}

export async function body<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown = {};
  const text = await request.text();
  if (text) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ApiError(400, 'invalid_json', 'The body is not valid JSON.');
    }
  }
  return schema.parse(raw);
}

/**
 * Writes need an `Idempotency-Key` header. Sending the same key again returns the first answer,
 * so an agent can safely retry after a timeout.
 */
export async function idempotent(ctx: Ctx, fn: () => Promise<{ status: number; body: unknown }>): Promise<Response> {
  const k = ctx.request.headers.get('idempotency-key');
  if (!k || k.length < 8 || k.length > 100)
    throw new ApiError(400, 'idempotency_key_required', 'Send an Idempotency-Key header (8 to 100 characters) with every write.');
  const key = `${ctx.user.id}:${ctx.request.method}:${new URL(ctx.request.url).pathname}:${k}`;
  const [seen] = await ctx.db.select().from(idempotency).where(eq(idempotency.key, key));
  if (seen) return json(seen.body, seen.status);
  const res = await fn();
  await ctx.db.insert(idempotency).values({ key, status: res.status, body: res.body as object }).onConflictDoNothing();
  return json(res.body, res.status);
}

/** The address the visitor used (behind Vercel or our own proxy too), for links we hand back. */
export function origin(request: Request): string {
  const h = request.headers;
  const host = h.get('x-forwarded-host') ?? h.get('host');
  if (!host) return new URL(request.url).origin;
  const proto = h.get('x-forwarded-proto') ?? new URL(request.url).protocol.replace(':', '');
  return `${proto}://${host}`;
}
