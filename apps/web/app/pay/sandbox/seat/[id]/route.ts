import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { seatForCheckout, settleSeat } from '@/server/community/sharing-book';

// The sandbox gateway's page for one traveller's part of a shared car (ADR 0041 part 4b). No card is asked for and no
// money moves. On a real gateway the part is held on the card, then charged once every part is held.

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function page(title: string, inner: string, status = 200) {
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Test payment</title>
<style>@font-face{font-family:Onest;src:url(/assets/fonts/onest.woff2) format("woff2");font-weight:100 900}body{margin:0;font-family:Onest,system-ui,sans-serif;color:#0B1B3F;background:#EEF2F8;min-height:100dvh;display:grid;place-items:center}main{background:#fff;border-radius:28px;padding:32px 28px;max-width:26rem;width:calc(100% - 32px);box-sizing:border-box}h1{font-size:1.5rem;margin:0 0 8px}p{color:#4C5A78;line-height:1.5}.sum{font-size:2rem;font-weight:650;color:#0B1B3F;margin:16px 0}button{font:inherit;font-weight:600;min-height:56px;width:100%;border-radius:999px;border:1px solid #DDE3EC;background:#fff;color:#0B1B3F;margin-top:12px;cursor:pointer}button.main{background:#0B1B3F;color:#fff;border-color:#0B1B3F}button:focus-visible,a:focus-visible{outline:3px solid #1F5FD0;outline-offset:2px}.tag{display:inline-block;background:#FDEBD3;color:#8A4B00;border-radius:999px;padding:4px 12px;font-size:.85rem;font-weight:600}a{color:#0B1B3F}</style></head><body><main>${inner}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}
const notHere = () => page('Not found', '<h1>This payment is not here</h1><p>Open it from your group, signed in with the same email.</p>', 404);

async function load(request: Request, id: string) {
  if (process.env.PAYMENTS_SANDBOX === '0') return { error: page('Not available', '<h1>Test payments are off</h1>', 404) };
  const user = await currentUser(request);
  if (!user) return { error: notHere() };
  const db = await getDb();
  const r = await seatForCheckout(db, user.id, id);
  return r ? { db, r } : { error: notHere() };
}

const form = (outcome: string, label: string, main = false) =>
  `<form method="post"><input type="hidden" name="outcome" value="${outcome}"><button${main ? ' class="main"' : ''} type="submit">${label}</button></form>`;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const x = await load(request, id);
  if (x.error) return x.error;
  const { seat, group } = x.r!;
  const amount = `${Math.round(seat.amountMinor / 100)} ${esc(seat.currency)}`;
  const tag = '<span class="tag">Test payment, no real money</span>';
  const back = `<p><a href="/community#group-${esc(group.id)}">Back to your group</a></p>`;
  if (seat.status === 'due' && group.status === 'picked')
    return page(
      'Pay your part',
      `${tag}<h1>Your part of the shared car</h1><p>${seat.seats} ${seat.seats === 1 ? 'seat' : 'seats'}. This stands in for the bank’s secure page: on the real site you type your card on the bank’s page, never on Ride2Room. The amount is only held on your card, and taken when everyone’s part is held.</p><p class="sum">${amount}</p>${form('succeeded', 'The hold goes through', true)}${form('failed', 'The payment fails')}${back}`,
    );
  const word = { held: 'Held on your card. We take it when everyone’s part is held.', charged: 'Paid. The car is booked.', released: 'Let go. Nothing was taken.', given_up: 'You left after booking. Nothing comes back for now; giving the seat to another traveller, with your money back, comes in a later step.' }[seat.status] ?? 'Not paid.';
  return page('Your part', `${tag}<h1>${amount}</h1><p>${esc(word)}</p>${back}`);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const x = await load(request, id);
  if (x.error) return x.error;
  const data = await request.formData();
  await settleSeat(x.db!, x.r!.seat.id, String(data.get('outcome')) === 'succeeded' ? 'succeeded' : 'failed').catch(() => null);
  return new Response(null, { status: 303, headers: { Location: `/community#group-${x.r!.group.id}` } });
}
