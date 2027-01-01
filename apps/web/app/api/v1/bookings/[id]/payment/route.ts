import { ApiError } from '@/server/errors';
import { api, json, origin } from '@/server/http';
import { gateway, startPayment } from '@/server/payments';
import { safeReturnTo } from '@/lib/return-to';

// Gives the address of the payment page. The customer (or an agent's owner) pays there; Ride2Room never sees the card.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const key = request.headers.get('idempotency-key');
    if (!key || key.length < 8) throw new ApiError(400, 'idempotency_key_required', 'Send an Idempotency-Key header with every write.');
    const p = await startPayment(ctx.db, ctx.user.id, (await params).id, key);
    const u = new URL(gateway().checkoutUrl(p.id), origin(request));
    // ?returnTo=ride2room://... : the apps get the person back after paying (ADR 0043). Only the apps' own addresses or a site path.
    const back = safeReturnTo(new URL(request.url).searchParams.get('returnTo'));
    if (back) u.searchParams.set('returnTo', back);
    const continueUrl = u.toString();
    return json({ payment: { id: p.id, status: p.status, amount: p.amountMinor / 100, currency: p.currency, gateway: p.gateway }, continueUrl }, 201);
  });
}
