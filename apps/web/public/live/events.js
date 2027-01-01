/*
 * Connects the approved event ticket page to Ride2Room's event API (ADR 0036).
 *
 * The page keeps its look and screens. This script adds the real step where the design has it:
 *   - an event date opens            -> the seats sold through Ride2Room are shown as taken
 *   - "Continue" to the details step -> the seats are really kept for 10 minutes (the clock shows the real time)
 *   - the payment step opens         -> the name and email go with the order
 *   - "The payment goes through / fails" -> the test payment gateway settles it
 *   - the tickets                    -> the real codes instead of the sample ones
 * A guest books without an account; the tickets join their account when they sign in later.
 *
 * It runs after the design's script and uses its globals: S, EV_DATA, cache, chosen, zoneLeft.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof EV_DATA === 'undefined' || typeof chosen !== 'function') return;

  const KEY = 'ride2room-live-events';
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
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  document.documentElement.dataset.live = 'on';
  // The design's own "jump to the last 10 seconds" button is for trying the design only.
  const style = document.createElement('style');
  style.textContent = '[data-act=soon]{display:none!important}';
  document.head.append(style);

  const $ = (q) => document.querySelector(q);
  const get = (id) => EV_DATA.EVENTS.find((e) => e.id === id);
  const eventHash = () => `event-${S.ev}${S.si ? '-s' + (S.si + 1) : ''}`;

  let tt;
  function toast(text) {
    const box = $('#toasts');
    if (!box) return;
    box.innerHTML = '';
    const x = document.createElement('div');
    x.className = 'fv-toast';
    x.textContent = text;
    box.append(x);
    clearTimeout(tt);
    tt = setTimeout(() => x.remove(), 6000);
  }

  async function call(method, path, body, idem) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idem) headers['Idempotency-Key'] = idem;
    const r = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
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

  /* ---------- what is still free on the chosen date ---------- */
  const zoneLive = {};
  const sampleZoneLeft = typeof zoneLeft === 'function' ? zoneLeft : null;
  if (sampleZoneLeft)
    window.zoneLeft = (e, si, z) => (zoneLive[e.id + si] && z[0] in zoneLive[e.id + si] ? zoneLive[e.id + si][z[0]] : sampleZoneLeft(e, si, z));

  /** Draws the seat step again with the design's own code (a press on the price key that leaves the choice as it was). */
  function redraw() {
    if (document.body.dataset.v !== 'event') return;
    const band = S.band;
    S.band = '';
    const b = document.createElement('button');
    b.type = 'button';
    b.hidden = true;
    b.dataset.band = band;
    document.body.append(b);
    b.click();
    b.remove();
  }

  let loading = '';
  async function loadFree() {
    const e = get(S.ev);
    if (!e || document.body.dataset.v !== 'event') return;
    const want = e.id + S.si;
    if (loading === want) return;
    loading = want;
    try {
      const r = await call('GET', `/api/v1/events/${encodeURIComponent(e.id)}?session=${S.si + 1}`);
      if (e.id + S.si !== want) return;
      if (r.seats && typeof cache !== 'undefined') {
        if (!cache[want] && typeof seats === 'function') seats(e, S.si);
        const free = new Map(r.seats.map((s) => [s.id, s.free]));
        // Seats this person keeps right now count as theirs, not as taken.
        if (L.order && !L.paid && L.until > Date.now() && L.ev === want) for (const id of L.seats || []) free.set(id, true);
        for (const s of cache[want] || []) if (free.has(s.id)) s.free = free.get(s.id);
        // A seat in the basket that someone else took meanwhile leaves the basket.
        const gone = S.seats.filter((id) => free.get(id) === false);
        if (gone.length) {
          S.seats = S.seats.filter((id) => !gone.includes(id));
          toast(gone.length === 1 ? 'One of your seats was just taken. Choose another one.' : 'Some of your seats were just taken. Choose others.');
        }
      }
      if (r.areas) zoneLive[want] = Object.fromEntries(r.areas.map((a) => [a.id, a.left]));
      redraw();
    } catch {
      /* the sample plan stays */
    } finally {
      loading = '';
    }
  }

  /* ---------- keeping the seats: a real order, made when the details step opens ---------- */
  const basket = () => {
    const e = get(S.ev);
    if (!e) return null;
    const c = chosen();
    if (!c.length) return null;
    const areas = {};
    if (!e.hall) for (const z of e.zones) if (S.z[z[0]]) areas[z[0]] = S.z[z[0]];
    return {
      event: e.id,
      session: S.si + 1,
      day: e.ses[S.si] && e.ses[S.si][0],
      ...(e.hall ? { seats: c.map((x) => x.id) } : { areas }),
      expectedTotal: c.reduce((a, x) => a + x.price, 0),
    };
  };
  const sig = (b) => JSON.stringify(b);

  async function drop() {
    if (!L.order || L.paid) return;
    const id = L.order;
    L.order = null;
    L.payment = null;
    keep();
    await call('POST', `/api/v1/tickets/orders/${id}/cancel`, undefined, newKey()).catch(() => null);
  }

  let holding = null;
  function hold() {
    holding = (async () => {
      const b = basket();
      if (!b) return;
      if (L.order && L.sig === sig(b) && L.until > Date.now()) {
        S.hold = L.until;
        return;
      }
      await drop();
      await session();
      const r = await call('POST', '/api/v1/events/orders', b, newKey());
      L = {
        order: r.order.id,
        payment: r.payment.id,
        sig: sig(b),
        until: Date.parse(r.order.payBy),
        ev: b.event + (b.session - 1),
        seats: b.seats || [],
        codes: null,
        paid: false,
      };
      keep();
      S.hold = L.until;
    })();
    holding.catch((err) => {
      toast(err.message);
      // The sample dates moved on at midnight in Baku while the page was open: draw the dates again.
      if (err.code === 'session_moved') {
        S.hold = 0;
        location.hash = eventHash();
        setTimeout(() => location.reload(), 1500);
        return;
      }
      if (['seat_taken', 'not_enough_places', 'price_changed', 'not_bookable'].includes(err.code)) {
        S.hold = 0;
        location.hash = eventHash();
      }
    });
    return holding;
  }

  async function details() {
    await holding;
    if (!L.order) await hold();
    await call('POST', `/api/v1/events/orders/${L.order}/details`, {
      name: (S.name || '').trim(),
      email: (S.email || '').trim(),
      ...((S.phone || '').trim() ? { phone: S.phone.trim() } : {}),
    });
  }

  /* ---------- the card step ---------- */
  const press = (outcome) =>
    fetch(`/pay/sandbox/${L.payment}`, {
      method: 'POST',
      body: new URLSearchParams({ outcome }),
      credentials: 'same-origin',
      redirect: 'manual',
    });
  const busy = (on) =>
    document.querySelectorAll('#pay [data-act]').forEach((b) => {
      b.disabled = on;
      if (on) b.setAttribute('aria-busy', 'true');
      else b.removeAttribute('aria-busy');
    });

  let preparing = null;
  document.addEventListener(
    'click',
    async (ev) => {
      const a = ev.target.closest && ev.target.closest('#pay [data-act=paid], #pay [data-act=payno]');
      if (!a) return;
      ev.stopPropagation();
      ev.preventDefault();
      busy(true);
      try {
        if (preparing) await preparing.catch(() => null);
        if (!L.order || basket() === null || L.sig !== sig(basket())) {
          await hold();
          await details();
        }
        if (a.dataset.act === 'paid') {
          await press('succeeded');
          const o = (await call('GET', `/api/v1/tickets/orders/${L.order}`)).order;
          if (o.status !== 'paid') throw new Error('The payment did not go through. Try again.');
          L.codes = o.tickets.map((t) => t.code);
          L.ref = o.ref;
          L.paid = true;
          keep();
          S.paid = true;
          S.hold = 0;
          location.hash = 'booked';
        } else {
          await press('failed');
          // A new try is a new order: this one lets its seats go at once.
          await drop();
          const p = $('#payerr');
          if (p) p.hidden = false;
        }
      } catch (err) {
        if (err && err.message) toast(err.message);
      } finally {
        busy(false);
      }
    },
    true,
  );

  /* ---------- the tickets: the real codes ---------- */
  function showCodes() {
    if (!L.codes || !S.paid) return;
    document.querySelectorAll('#booked [data-l=tickets] .tk .r').forEach((r, n) => {
      const code = L.codes[n];
      const b = r.querySelector('b');
      if (!code || !b || b.dataset.live === code) return;
      b.textContent = code;
      b.dataset.live = code;
      for (const node of [...r.childNodes]) if (node.nodeType === 3) node.remove();
      r.append(document.createTextNode(`Test booking ${L.ref || ''}: not valid at the door yet`));
    });
  }
  const list = $('#booked [data-l=tickets]');
  if (list) new MutationObserver(showCodes).observe(list, { childList: true });

  /* ---------- steps ---------- */
  let last = location.hash;
  function step() {
    const h = location.hash;
    if (/^#event-/.test(h)) loadFree();
    // Back on the seats, the kept seats stay kept; they are let go only when the choice changes (see hold()).
    if (h === '#details' && /^#event-/.test(last)) hold();
    if (h === '#pay' && last !== '#pay') {
      preparing = details();
      preparing.catch((err) => {
        toast(err.message);
        if (err.code === 'seats_not_kept') location.hash = eventHash();
        else location.hash = 'details';
      });
    }
    if (h === '#booked') showCodes();
    last = h;
  }
  addEventListener('hashchange', step);
  if (/^#event-/.test(location.hash)) loadFree();
  if (/^#(details|pay)$/.test(location.hash) && chosen().length && !S.paid) hold();
  showCodes();
})();
