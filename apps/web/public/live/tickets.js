/*
 * Connects the approved ticket page to Ride2Room's ticket API (ADR 0011).
 *
 * The page keeps its look and screens. This script adds the real step where the design has it:
 *   - opening the payment step (#pay)          -> the tickets are booked at the shown price
 *   - "The payment goes through / fails"       -> the test payment gateway settles it
 *   - the booked tickets                       -> show the real door codes instead of the sample ones
 * No email code is needed: a guest books, and the tickets join their account when they sign in later.
 *
 * It runs after the design's script and uses its globals: S, ACT, go, toast, sum.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof ACT === 'undefined') return;

  const KEY = 'farvay-live-tickets';
  let L = {};
  try {
    L = JSON.parse(sessionStorage.getItem(KEY) || '{}');
  } catch {
    L = {};
  }
  const keep = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(L));
    } catch {
      /* private mode */
    }
  };
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  document.documentElement.dataset.live = 'on';

  async function call(method, path, body, idem) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idem) headers['Idempotency-Key'] = idem;
    const r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
    let j = null;
    try {
      j = await r.json();
    } catch {
      j = null;
    }
    if (!r.ok) {
      const e = new Error((j && j.error && j.error.message) || 'Something went wrong. Try again in a minute.');
      e.code = (j && j.error && j.error.code) || String(r.status);
      throw e;
    }
    return j;
  }

  /** A signed-in traveller keeps their account; anyone else books as a guest. */
  async function session() {
    const s = await call('GET', '/api/auth/get-session').catch(() => null);
    if (s && s.user) return;
    await call('POST', '/api/auth/sign-in/anonymous', {});
  }

  const phone = () => {
    const p = (S.phone || '').replace(/[^0-9+ ]/g, ' ').replace(/\s+/g, ' ').trim();
    return p ? p : undefined;
  };
  const items = () =>
    S.items.map((i) => ({
      place: i.id,
      day: i.day,
      ...(i.slot ? { slot: i.slot } : {}),
      ...(i.combo ? { combo: i.combo } : {}),
      quantities: Object.fromEntries(Object.entries(i.q || {}).filter(([, n]) => n > 0)),
    }));

  /* ---------- booking, when the payment step opens ---------- */
  let preparing = null;

  async function book() {
    await session();
    const r = await call(
      'POST',
      '/api/v1/tickets/orders',
      {
        items: items(),
        name: (S.name || '').trim(),
        email: (S.email || '').trim(),
        ...(phone() ? { phone: phone() } : {}),
        expectedTotal: sum(),
      },
      key(),
    );
    L.order = r.order.id;
    L.payment = r.payment.id;
    L.codes = null;
    keep();
  }

  function prepare() {
    if (!S.items.length) return;
    L.payment = null;
    preparing = book().catch((err) => {
      toast(err.message);
      const i = S.items[0];
      if (['not_enough_seats', 'not_bookable', 'price_changed'].includes(err.code) && i) go(`ticket-${i.id}`);
      else go('details');
      throw err;
    });
    preparing.catch(() => {});
  }

  const press = (outcome) =>
    fetch(`/pay/sandbox/${L.payment}`, { method: 'POST', body: new URLSearchParams({ outcome }), credentials: 'same-origin', redirect: 'manual' });
  const order = async () => (await call('GET', `/api/v1/tickets/orders/${L.order}`)).order;
  const busy = (on) =>
    document.querySelectorAll('#pay [data-act]').forEach((b) => {
      b.disabled = on;
      if (on) b.setAttribute('aria-busy', 'true');
      else b.removeAttribute('aria-busy');
    });

  async function live(fn, orig) {
    busy(true);
    try {
      if (preparing) await preparing;
      if (!L.payment) {
        prepare();
        await preparing;
      }
      await fn();
      orig();
    } catch (err) {
      if (err && err.message) toast(err.message);
    } finally {
      busy(false);
    }
  }

  /* ---------- the card step ---------- */
  const paid = ACT.paid,
    payno = ACT.payno;
  ACT.paid = () =>
    live(async () => {
      await press('succeeded');
      const o = await order();
      if (o.status !== 'paid') throw new Error('The payment did not go through. Try again.');
      L.codes = o.tickets.map((t) => t.code);
      L.ref = o.ref;
      keep();
    }, () => {
      paid();
      showCodes();
    });
  ACT.payno = () =>
    live(async () => {
      await press('failed');
      // A new try is a new order: this one lets its seats go at once.
      await call('POST', `/api/v1/tickets/orders/${L.order}/cancel`, undefined, key()).catch(() => null);
      L.payment = null;
      keep();
    }, payno);

  /* ---------- the booked tickets: the real codes ---------- */
  function showCodes() {
    if (!L.codes || !S.paid) return;
    document.querySelectorAll('#booked [data-l=tickets] .tk .r').forEach((r, n) => {
      const code = L.codes[n];
      const b = r.querySelector('b');
      if (!code || !b || b.dataset.live === code) return;
      b.textContent = code;
      b.dataset.live = code;
      // The design's note after the code says it is a sample; the payment here is a test, so say that instead.
      for (const node of [...r.childNodes]) if (node.nodeType === 3) node.remove();
      r.append(document.createTextNode(`Test booking ${L.ref || ''}: not valid at the gate yet`));
    });
  }
  const list = document.querySelector('#booked [data-l=tickets]');
  if (list) new MutationObserver(showCodes).observe(list, { childList: true });

  /* ---------- steps ---------- */
  let last = location.hash;
  addEventListener('hashchange', () => {
    if (location.hash === '#pay' && last !== '#pay') prepare();
    if (location.hash === '#booked') showCodes();
    last = location.hash;
  });
  if (location.hash === '#pay' && S.items.length) prepare();
  showCodes();
})();
