import { currentUser } from '@/server/auth';
import { safeReturnTo, withOutcome } from '@/lib/return-to';
import { getDb } from '@/server/db';
import { hotelById } from '@/lib/hotels';
import { newId } from '@/server/ids';
import { sandboxNotices, takeNotice } from '@/server/payments/notice';
import { groupForCheckout } from '@/server/way';

// The sandbox gateway's page for several parts of a trip paid together (ADR 0040). Each part keeps its own payment,
// so a part cancelled later gives back only its own amount. No card is asked for and no money moves.

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const money = (minor: number) => `${Math.round(minor / 100)} AZN`;

function page(title: string, inner: string, status = 200) {
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Test payment</title>
<style>@font-face{font-family:Onest;src:url(/assets/fonts/onest.woff2) format("woff2");font-weight:100 900}body{margin:0;font-family:Onest,system-ui,sans-serif;color:#0B1B3F;background:#EEF2F8;min-height:100dvh;display:grid;place-items:center}main{background:#fff;border-radius:28px;padding:32px 28px;max-width:28rem;width:calc(100% - 32px);box-sizing:border-box}h1{font-size:1.5rem;margin:0 0 8px}p{color:#4C5A78;line-height:1.5}ul{list-style:none;padding:0;margin:16px 0}li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #EEF2F8}li span{color:#4C5A78}.sum{font-size:2rem;font-weight:650;color:#0B1B3F;margin:16px 0}button{font:inherit;font-weight:600;min-height:56px;width:100%;border-radius:999px;border:1px solid #DDE3EC;background:#fff;color:#0B1B3F;margin-top:12px;cursor:pointer}button.main{background:#0B1B3F;color:#fff;border-color:#0B1B3F}button:focus-visible,a:focus-visible{outline:3px solid #1F5FD0;outline-offset:2px}.tag{display:inline-block;background:#FDEBD3;color:#8A4B00;border-radius:999px;padding:4px 12px;font-size:.85rem;font-weight:600}a{color:#0B1B3F}</style></head><body><main>${inner}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}
const notHere = () => page('Not found', '<h1>This payment is not here</h1><p>Open it from your trip, signed in with the same email.</p>', 404);

async function load(request: Request, id: string) {
  if (process.env.PAYMENTS_SANDBOX === '0') return { error: page('Not available', '<h1>Test payments are off</h1>', 404) };
  const db = await getDb();
  const user = await currentUser(request);
  if (!user) return { error: notHere() };
  const g = await groupForCheckout(db, user.id, id);
  return g ? { db, g } : { error: notHere() };
}

const WORD: Record<string, string> = { succeeded: 'Paid', captured: 'Paid', authorized: 'Held on the card', refunded: 'Paid back', failed: 'Not paid', voided: 'Not paid in time' };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if (r.error) return r.error;
  const { cars, hotels } = r.g!;
  const rows = [
    ...cars.map(({ p, b }) => ({ t: `Ride ${b.ref}`, minor: p.amountMinor, st: p.status })),
    ...hotels.map(({ p, b }) => ({ t: `${hotelById(b.hotelId)?.name ?? 'Hotel'}, ${b.ref}`, minor: p.amountMinor, st: p.status })),
  ];
  const total = rows.reduce((s, x) => s + x.minor, 0);
  const pending = rows.some((x) => x.st === 'pending');
  const tag = '<span class="tag">Test payment, no real money</span>';
  const list = `<ul>${rows.map((x) => `<li><b>${esc(x.t)}</b><span>${money(x.minor)}${pending ? '' : `, ${esc(WORD[x.st] ?? x.st)}`}</span></li>`).join('')}</ul>`;
  const missed = rows.some((x) => x.st !== 'succeeded' && x.st !== 'captured');
  const why = missed
    ? '<p>Some parts did not go through. The parts that are paid stay yours. Go back to your plan to pay the rest while the prices hold.</p>'
    : '';
  if (!pending) return page('Payment', `${tag}<h1>Your trip</h1>${why}${list}<p><a href="/plan">Back to your trip plan</a></p>`);
  return page(
    'Pay',
    `${tag}<h1>Pay for ${rows.length} parts of your trip</h1><p>This stands in for the bank’s secure page. On the real site you type your card here, on the bank’s page, never on Ride2Room. Each part is paid on its own, so cancelling one later gives back only its own amount.</p>${list}<p class="sum">${money(total)}</p>
<form method="post"><input type="hidden" name="outcome" value="succeeded"><button class="main" type="submit">The payment goes through</button></form>
<form method="post"><input type="hidden" name="outcome" value="failed"><button type="submit">The payment fails</button></form>`,
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if (r.error) return r.error;
  const outcome = String((await request.formData()).get('outcome')) === 'succeeded' ? 'succeeded' : 'failed';
  // The test page plays the bank: one signed notice per part, through the same checks as a real gateway's.
  for (const { p } of [...r.g!.cars, ...r.g!.hotels]) {
    if (p.status !== 'pending') continue;
    const body = JSON.stringify({ id: newId(), payment: p.id, outcome, amountMinor: p.amountMinor, currency: p.currency });
    const notice = sandboxNotices.read(new Headers({ 'r2r-signature': sandboxNotices.sign(body) }), body);
    await takeNotice(r.db!, 'sandbox', notice).catch(() => null);
  }
  const to = safeReturnTo(new URL(request.url).searchParams.get('returnTo'));
  if (to) return new Response(null, { status: 303, headers: { Location: withOutcome(to, id, outcome === 'succeeded' ? 'paid' : 'failed') } });
  return new Response(null, { status: 303, headers: { Location: `/pay/sandbox/group/${id}` } });
}
