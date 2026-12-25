import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { getPaymentForCheckout, settlePayment } from '@/server/payments';

// The sandbox gateway's own page: a stand-in for the bank's page until Del names the real gateway.
// No card is asked for and no money moves. Turned off with PAYMENTS_SANDBOX=0.

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function page(title: string, inner: string, status = 200) {
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Test payment</title>
<style>@font-face{font-family:Onest;src:url(/assets/fonts/onest.woff2) format("woff2");font-weight:100 900}body{margin:0;font-family:Onest,system-ui,sans-serif;color:#0B1B3F;background:#EEF2F8;min-height:100dvh;display:grid;place-items:center}main{background:#fff;border-radius:28px;padding:32px 28px;max-width:26rem;width:calc(100% - 32px);box-sizing:border-box}h1{font-size:1.5rem;margin:0 0 8px}p{color:#4C5A78;line-height:1.5}.sum{font-size:2rem;font-weight:650;color:#0B1B3F;margin:16px 0}button{font:inherit;font-weight:600;min-height:56px;width:100%;border-radius:999px;border:1px solid #DDE3EC;background:#fff;color:#0B1B3F;margin-top:12px;cursor:pointer}button.main{background:#0B1B3F;color:#fff;border-color:#0B1B3F}button:focus-visible,a:focus-visible{outline:3px solid #1F5FD0;outline-offset:2px}.tag{display:inline-block;background:#FDEBD3;color:#8A4B00;border-radius:999px;padding:4px 12px;font-size:.85rem;font-weight:600}a{color:#0B1B3F}</style></head><body><main>${inner}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

async function load(request: Request, id: string) {
  if (process.env.PAYMENTS_SANDBOX === '0') return { error: page('Not available', '<h1>Test payments are off</h1>', 404) };
  const db = await getDb();
  const user = await currentUser(request);
  const row = await getPaymentForCheckout(db, id);
  if (!row || !user || row.b.customerId !== user.id)
    return { error: page('Not found', '<h1>This payment is not here</h1><p>Open it from your booking, signed in with the same email.</p>', 404) };
  return { db, row };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if (r.error) return r.error;
  const { p, b } = r.row;
  const amount = `${(p.amountMinor / 100).toFixed(0)} ${esc(p.currency)}`;
  if (p.status !== 'pending')
    return page('Payment', `<span class="tag">Test payment</span><h1>${p.status === 'succeeded' ? 'Paid' : 'Not paid'}</h1><p>Booking ${esc(b.ref)}: ${amount}.</p><p><a href="/api/v1/bookings/${esc(b.id)}">See the booking</a></p>`);
  return page(
    'Pay',
    `<span class="tag">Test payment, no real money</span><h1>Pay for booking ${esc(b.ref)}</h1><p>This stands in for the bank’s secure page. On the real site you type your card here, on the bank’s page, never on Farvay.</p><p class="sum">${amount}</p>
<form method="post"><input type="hidden" name="outcome" value="succeeded"><button class="main" type="submit">The payment goes through</button></form>
<form method="post"><input type="hidden" name="outcome" value="failed"><button type="submit">The payment fails</button></form>`,
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if (r.error) return r.error;
  const form = await request.formData();
  const outcome = form.get('outcome') === 'succeeded' ? 'succeeded' : 'failed';
  await settlePayment(r.db, id, outcome);
  return new Response(null, { status: 303, headers: { Location: `/pay/sandbox/${id}` } });
}
