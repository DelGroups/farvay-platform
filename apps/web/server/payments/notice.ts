import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { hotelPayment, payment, paymentNotice, ticketPayment, tourPayment } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import { settleHotelPayment } from '../hotels/service';
import { settleTicketPayment } from '../tickets/service';
import { settleTourPayment } from '../tours';
import { settlePayment } from './index';

// A gateway tells us how a payment ended by a signed notice to /api/v1/payments/notice/{gateway} (ADR 0023). We believe a
// notice only when its signature, time and amount check out; each notice counts once. The sandbox signs the same way, so
// the whole path is used today; a real gateway brings its own reader and secret in an adapter.

export type Notice = { id: string; paymentId: string; outcome: 'succeeded' | 'failed'; amountMinor: number; currency: string };

export interface NoticeReader {
  name: string;
  /** Checks the signature and time; throws 401 when they are wrong. */
  read(headers: Headers, body: string, now?: Date): Notice;
}

const SandboxBody = z.object({
  id: z.string().min(8).max(80),
  payment: z.string().min(8).max(80),
  outcome: z.enum(['succeeded', 'failed']),
  amountMinor: z.number().int().nonnegative(),
  currency: z.string().length(3),
});

const TOLERANCE_S = 300;
function sandboxSecret() {
  const own = process.env.PAYMENTS_SANDBOX_SECRET;
  if (own) return own;
  // Derived from the site's own secret so tests and previews work without another setting; never a real gateway's.
  const base = process.env.BETTER_AUTH_SECRET;
  if (!base && process.env.NODE_ENV === 'production') throw new ApiError(503, 'not_set_up', 'Test payments are not set up.');
  return createHmac('sha256', base ?? 'dev-only').update('sandbox-payment-notice').digest('hex');
}
const mac = (secret: string, t: string, body: string) => createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');

export const sandboxNotices: NoticeReader & { sign(body: string, now?: Date): string } = {
  name: 'sandbox',
  sign(body, now = new Date()) {
    const t = String(Math.floor(now.getTime() / 1000));
    return `t=${t},v1=${mac(sandboxSecret(), t, body)}`;
  },
  read(headers, body, now = new Date()) {
    const sig = headers.get('r2r-signature') ?? '';
    const t = /(?:^|,)t=(\d{1,12})(?:,|$)/.exec(sig)?.[1];
    const v1 = /(?:^|,)v1=([0-9a-f]{64})(?:,|$)/.exec(sig)?.[1];
    if (!t || !v1) throw new ApiError(401, 'bad_signature', 'The notice is not signed.');
    if (Math.abs(now.getTime() / 1000 - Number(t)) > TOLERANCE_S) throw new ApiError(401, 'stale_notice', 'The notice is too old.');
    const want = Buffer.from(mac(sandboxSecret(), t, body), 'hex');
    if (!timingSafeEqual(want, Buffer.from(v1, 'hex'))) throw new ApiError(401, 'bad_signature', 'The signature does not match.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new ApiError(400, 'bad_notice', 'The notice is not JSON.');
    }
    const b = SandboxBody.parse(parsed);
    return { id: b.id, paymentId: b.payment, outcome: b.outcome, amountMinor: b.amountMinor, currency: b.currency.toUpperCase() };
  },
};

const READERS: Record<string, NoticeReader> = { sandbox: sandboxNotices };

export function noticeReader(name: string): NoticeReader | null {
  if (name === 'sandbox' && process.env.PAYMENTS_SANDBOX === '0') return null;
  return Object.hasOwn(READERS, name) ? READERS[name]! : null;
}

/** Which of our payment kinds this is, with what we asked for. */
async function findPayment(db: Db, id: string) {
  const [t] = await db.select({ amountMinor: payment.amountMinor, currency: payment.currency, gateway: payment.gateway, status: payment.status }).from(payment).where(eq(payment.id, id));
  if (t) return { kind: 'transfer' as const, ...t };
  const [h] = await db.select({ amountMinor: hotelPayment.amountMinor, currency: hotelPayment.currency, gateway: hotelPayment.gateway, status: hotelPayment.status }).from(hotelPayment).where(eq(hotelPayment.id, id));
  if (h) return { kind: 'hotel' as const, ...h };
  const [k] = await db.select({ amountMinor: ticketPayment.amountMinor, currency: ticketPayment.currency, gateway: ticketPayment.gateway, status: ticketPayment.status }).from(ticketPayment).where(eq(ticketPayment.id, id));
  if (k) return { kind: 'ticket' as const, ...k };
  const [o] = await db.select({ amountMinor: tourPayment.amountMinor, currency: tourPayment.currency, gateway: tourPayment.gateway, status: tourPayment.status }).from(tourPayment).where(eq(tourPayment.id, id));
  if (o) return { kind: 'tour' as const, ...o };
  return null;
}

/** Payment states that mean the gateway took (or held, or checked) the card. A voided payment paid late is refunded by settle. */
const TAKEN = ['succeeded', 'captured', 'authorized', 'verified', 'refunded'];

/** Takes a verified notice: unknown payment, other gateway or wrong amount are refused; a repeat changes nothing. */
export async function takeNotice(db: Db, gatewayName: string, n: Notice) {
  const p = await findPayment(db, n.paymentId);
  if (!p || p.gateway !== gatewayName) throw new ApiError(404, 'not_found', 'No such payment for this gateway.');
  if (n.outcome === 'succeeded' && (n.amountMinor !== p.amountMinor || n.currency !== p.currency)) {
    await record(db, 'payment', n.paymentId, 'payment.notice_refused', `gateway:${gatewayName}`, {
      notice: n.id, reason: 'amount_mismatch', amountMinor: n.amountMinor, currency: n.currency,
    });
    throw new ApiError(409, 'amount_mismatch', 'The amount does not match the payment.');
  }
  const [fresh] = await db
    .insert(paymentNotice)
    .values({ id: `${gatewayName}:${n.id}`, gateway: gatewayName, paymentId: n.paymentId, outcome: n.outcome, amountMinor: n.amountMinor, currency: n.currency })
    .onConflictDoNothing()
    .returning();
  if (!fresh) return { repeat: true };
  try {
    await record(db, 'payment', n.paymentId, 'payment.notice', `gateway:${gatewayName}`, { notice: n.id, outcome: n.outcome, was: p.status });
    const late = (n.outcome === 'succeeded' && p.status === 'failed') || (n.outcome === 'failed' && TAKEN.includes(p.status));
    if (late) {
      // The payment already ended another way, e.g. "succeeded" after "failed": money may be taken with nothing booked.
      // Written down for the team to check and refund; the payment itself is not changed by a late notice.
      await record(db, 'payment', n.paymentId, 'payment.notice_late', `gateway:${gatewayName}`, { notice: n.id, outcome: n.outcome, was: p.status });
    }
    if (p.kind === 'transfer') await settlePayment(db, n.paymentId, n.outcome);
    else if (p.kind === 'hotel') await settleHotelPayment(db, n.paymentId, n.outcome);
    else if (p.kind === 'ticket') await settleTicketPayment(db, n.paymentId, n.outcome);
    else await settleTourPayment(db, n.paymentId, n.outcome);
  } catch (e) {
    // Not settled: forget the notice so the gateway's next try is taken again instead of answered as a repeat.
    await db.delete(paymentNotice).where(eq(paymentNotice.id, fresh.id));
    throw e;
  }
  return { repeat: false };
}
