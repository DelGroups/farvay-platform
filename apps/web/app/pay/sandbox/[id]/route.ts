import { currentUser } from '@/server/auth';
import { safeReturnTo, withOutcome } from '@/lib/return-to';
import { getDb } from '@/server/db';
import { getPaymentForCheckout } from '@/server/payments';
import { getHotelPaymentForCheckout, hotelAnswer, hotelCompanies } from '@/server/hotels/service';
import { hotelById } from '@/lib/hotels';
import { getTicketPaymentForCheckout } from '@/server/tickets/service';
import { getTourPaymentForCheckout } from '@/server/tours';
import { tourById } from '@/lib/tours';
import { newId } from '@/server/ids';
import { sandboxNotices, takeNotice } from '@/server/payments/notice';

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

const notHere = () => page('Not found', '<h1>This payment is not here</h1><p>Open it from your booking, signed in with the same email.</p>', 404);

async function load(request: Request, id: string) {
  if (process.env.PAYMENTS_SANDBOX === '0') return { error: page('Not available', '<h1>Test payments are off</h1>', 404) };
  const db = await getDb();
  const user = await currentUser(request);
  if (!user) return { error: notHere() };
  const row = await getPaymentForCheckout(db, id);
  if (row) return row.b.customerId === user.id ? { db, row } : { error: notHere() };
  const hotel = await getHotelPaymentForCheckout(db, id);
  if (hotel && hotel.b.customerId === user.id) return { db, hotel };
  const ticket = await getTicketPaymentForCheckout(db, id);
  if (ticket && ticket.o.customerId === user.id) return { db, ticket };
  const tour = await getTourPaymentForCheckout(db, id);
  if (tour && tour.b.customerId === user.id) return { db, tour };
  return { error: notHere() };
}

const form = (outcome: string, label: string, main = false) =>
  `<form method="post"><input type="hidden" name="outcome" value="${outcome}"><button${main ? ' class="main"' : ''} type="submit">${label}</button></form>`;

function hotelPage(r: NonNullable<Awaited<ReturnType<typeof getHotelPaymentForCheckout>>>, joined: boolean) {
  const { p, b } = r;
  const name = esc(hotelById(b.hotelId)?.name ?? b.hotelId);
  const total = `${(b.totalMinor / 100).toFixed(0)} AZN`;
  const tag = '<span class="tag">Test payment, no real money</span>';
  if (p.status === 'pending') {
    if (p.kind === 'card_check')
      return page('Check your card', `${tag}<h1>Check your card for ${name}</h1><p>Nothing is taken now. You pay at the hotel.</p><p class="sum">${total}</p>${form('succeeded', 'The card is fine', true)}${form('failed', 'The card does not work')}`);
    const hold = p.kind === 'hold';
    return page(
      'Pay',
      `${tag}<h1>${hold ? 'Hold' : 'Pay'} for ${name}</h1><p>This stands in for the bank’s secure page. On the real site you type your card here, on the bank’s page, never on Ride2Room.${hold ? ' The amount is only held on your card, and taken when the hotel says yes, within 30 minutes.' : ''}</p><p class="sum">${total}</p>${form('succeeded', 'The payment goes through', true)}${form('failed', 'The payment fails')}`,
    );
  }
  if (b.status === 'waiting_hotel' && joined)
    return page('Waiting for the hotel', `${tag}<h1>${name} answers within 30 minutes</h1><p>Booking ${esc(b.ref)}. The hotel answers in its own panel.</p>`);
  if (b.status === 'waiting_hotel')
    return page('Waiting for the hotel', `${tag}<h1>${name} answers within 30 minutes</h1><p>Booking ${esc(b.ref)}. In this test you choose the hotel’s answer.</p>${form('hotel_yes', 'The hotel says yes', true)}${form('hotel_no', 'The hotel has no room')}`);
  const word = { confirmed: 'Booked', declined: 'The hotel has no room', cancelled: 'Cancelled', expired: 'Not paid in time' }[b.status] ?? 'Not paid';
  const back = p.status === 'refunded' ? ' The money went back to your card.' : '';
  return page('Payment', `${tag}<h1>${esc(word)}</h1><p>Booking ${esc(b.ref)}, ${name}: ${total}.${back}</p><p><a href="/api/v1/hotels/bookings/${esc(b.id)}">See the booking</a></p>`);
}

function ticketPage(r: NonNullable<Awaited<ReturnType<typeof getTicketPaymentForCheckout>>>) {
  const { p, o } = r;
  const total = `${(p.amountMinor / 100).toFixed(0)} AZN`;
  const tag = '<span class="tag">Test payment, no real money</span>';
  // Event seats are kept before the buyer's details (ADR 0036): the card page opens only once we know who the tickets are for.
  if (p.status === 'pending' && (!o.guestName || !o.guestEmail))
    return page('Your details first', `${tag}<h1>Give your name and email first</h1><p>Tickets ${esc(o.ref)}: go back to the details step, then pay.</p>`, 409);
  if (p.status === 'pending')
    return page(
      'Pay',
      `${tag}<h1>Pay for tickets ${esc(o.ref)}</h1><p>This stands in for the bank’s secure page. On the real site you type your card here, on the bank’s page, never on Ride2Room.</p><p class="sum">${total}</p>${form('succeeded', 'The payment goes through', true)}${form('failed', 'The payment fails')}`,
    );
  const word = { captured: 'Paid', refunded: 'Paid back', partly_refunded: 'Partly paid back', failed: 'Not paid', voided: 'Not paid in time' }[p.status] ?? 'Not paid';
  return page('Payment', `${tag}<h1>${esc(word)}</h1><p>Tickets ${esc(o.ref)}: ${total}.</p><p><a href="/api/v1/tickets/orders/${esc(o.id)}">See the tickets</a></p>`);
}

function tourPage(r: NonNullable<Awaited<ReturnType<typeof getTourPaymentForCheckout>>>) {
  const { p, b } = r;
  const total = `${(p.amountMinor / 100).toFixed(0)} AZN`;
  const name = esc(tourById(b.tourId)?.name ?? b.tourId);
  const tag = '<span class="tag">Test payment, no real money</span>';
  if (p.status === 'pending')
    return page(
      'Pay',
      `${tag}<h1>Pay for ${name}</h1><p>Tour ${esc(b.ref)}, ${esc(b.day)}. This stands in for the bank’s secure page. On the real site you type your card here, on the bank’s page, never on Ride2Room.</p><p class="sum">${total}</p>${form('succeeded', 'The payment goes through', true)}${form('failed', 'The payment fails')}`,
    );
  const word = { captured: 'Paid', refunded: 'Paid back', failed: 'Not paid', voided: 'Not paid in time' }[p.status] ?? 'Not paid';
  return page('Payment', `${tag}<h1>${esc(word)}</h1><p>Tour ${esc(b.ref)}, ${name}: ${total}.</p><p><a href="/api/v1/tours/bookings/${esc(b.id)}">See the booking</a></p>`);
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if (r.error) return r.error;
  if (r.hotel) return hotelPage(r.hotel, (await hotelCompanies(r.db!, [r.hotel.b.hotelId])).has(r.hotel.b.hotelId));
  if (r.ticket) return ticketPage(r.ticket);
  if (r.tour) return tourPage(r.tour);
  const { p, b } = r.row!;
  const amount = `${(p.amountMinor / 100).toFixed(0)} ${esc(p.currency)}`;
  if (p.status !== 'pending')
    return page('Payment', `<span class="tag">Test payment</span><h1>${p.status === 'succeeded' ? 'Paid' : p.status === 'refunded' ? 'Paid back' : 'Not paid'}</h1><p>Booking ${esc(b.ref)}: ${amount}.</p><p><a href="/api/v1/bookings/${esc(b.id)}">See the booking</a></p>`);
  return page(
    'Pay',
    `<span class="tag">Test payment, no real money</span><h1>Pay for booking ${esc(b.ref)}</h1><p>This stands in for the bank’s secure page. On the real site you type your card here, on the bank’s page, never on Ride2Room.</p><p class="sum">${amount}</p>
<form method="post"><input type="hidden" name="outcome" value="succeeded"><button class="main" type="submit">The payment goes through</button></form>
<form method="post"><input type="hidden" name="outcome" value="failed"><button type="submit">The payment fails</button></form>`,
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(request, id);
  if (r.error) return r.error;
  const data = await request.formData();
  const asked = String(data.get('outcome'));
  const back = new Response(null, { status: 303, headers: { Location: `/pay/sandbox/${id}` } });
  // A hotel whose company has joined answers only in its own panel, never from the traveller's test page.
  if (r.hotel && (asked === 'hotel_yes' || asked === 'hotel_no')) {
    if (!(await hotelCompanies(r.db!, [r.hotel.b.hotelId])).has(r.hotel.b.hotelId))
      await hotelAnswer(r.db!, r.hotel.b.id, asked === 'hotel_yes' ? 'yes' : 'no', `provider:${r.hotel.b.hotelId}`).catch(() => null);
    return back;
  }
  if (r.ticket && asked === 'succeeded' && (!r.ticket.o.guestName || !r.ticket.o.guestEmail))
    return new Response(JSON.stringify({ error: { code: 'details_needed', message: 'Give your name and email before paying.' } }), {
      status: 409,
      headers: { 'Content-Type': 'application/json' },
    });
  // The test page plays the bank: it sends the same signed notice a real gateway would, through the same checks.
  const p = r.hotel?.p ?? r.ticket?.p ?? r.tour?.p ?? r.row!.p;
  const body = JSON.stringify({ id: newId(), payment: id, outcome: asked === 'succeeded' ? 'succeeded' : 'failed', amountMinor: p.amountMinor, currency: p.currency });
  const notice = sandboxNotices.read(new Headers({ 'r2r-signature': sandboxNotices.sign(body) }), body);
  await takeNotice(r.db!, 'sandbox', notice).catch(() => null);
  // Back to the app that opened the page (ADR 0043), with what happened; otherwise the page shows it.
  const to = safeReturnTo(new URL(request.url).searchParams.get('returnTo'));
  if (to) return new Response(null, { status: 303, headers: { Location: withOutcome(to, id, asked === 'succeeded' ? 'paid' : 'failed') } });
  return back;
}
