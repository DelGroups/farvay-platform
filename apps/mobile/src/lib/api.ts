import { API_BASE } from './config';

/** A stable error from the API: code + message (the API never sends stack traces). */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let token: string | null = null;
export function setToken(t: string | null) {
  token = t;
}
export function getToken() {
  return token;
}

export function uuid(): string {
  // crypto.randomUUID exists in Hermes on SDK 58; a fallback keeps web and tests safe.
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

type Opts = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; idempotencyKey?: string; signal?: AbortSignal };

/** Calls the public API with the session as a bearer token. Every write carries an Idempotency-Key, so a retry never books twice. */
export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const form = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  if (opts.body !== undefined && !form) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['idempotency-key'] = opts.idempotencyKey ?? uuid();
  let res: Response;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: opts.body === undefined ? undefined : form ? (opts.body as FormData) : JSON.stringify(opts.body), signal: opts.signal });
  } catch {
    throw new ApiError(0, 'offline', 'No connection. Check your internet and try again.');
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string }; message?: string; code?: string } | null) ?? {};
    throw new ApiError(res.status, e.error?.code ?? e.code ?? 'error', e.error?.message ?? e.message ?? 'Something went wrong. Please try again.');
  }
  return data as T;
}

/** Better Auth sign-in calls answer with the session in the set-auth-token header. */
export async function authCall(path: string, body: unknown): Promise<{ data: unknown; token: string | null }> {
  let res: Response;
  try {
    res = await fetch(API_BASE + '/api/auth' + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'offline', 'No connection. Check your internet and try again.');
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = (data as { message?: string; code?: string } | null) ?? {};
    throw new ApiError(res.status, e.code ?? 'error', e.code === 'INVALID_OTP' ? 'That code is not right. Check the email and try again.' : (e.message ?? 'Something went wrong. Please try again.'));
  }
  return { data, token: res.headers.get('set-auth-token') };
}
