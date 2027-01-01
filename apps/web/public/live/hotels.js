/*
 * Connects the approved hotel page to Ride2Room's booking API (ADR 0006, ADR 0007).
 *
 * The page keeps its look and screens. This script adds the real step where the design has it:
 *   - "Ask for a better price" (#fask)       -> the same stay is sent to those hotels, with the filters as wishes
 *   - a "Room size" filter after "Beds"      -> part of the wishes (ADR 0033; serve-time addition to the approved page)
 *   - opening the payment step (#pay)        -> the room is booked at the shown price (or the lower one)
 *   - "The payment goes through / fails",
 *     "The card is fine / does not work"     -> the test payment gateway settles it
 *   - "The hotel says yes / has no room"     -> the hotel's answer (sandbox, until hotels have their panel)
 * No email code is needed: a guest books, and the booking joins their account when they sign in later.
 * The airport car added to a stay (ADR 0015) is booked with it: this script adds a "Flight number" field under the
 * car switch, and the number and size of every bag with the transfer page's sizes (serve-time additions to the
 * approved page), so the driver can follow the flight and knows the bags fit.
 *
 * It runs after the design's script and uses its globals: S, ACT, go, get, toast, wait.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof ACT === 'undefined') return;

  const KEY = 'farvay-live-hotels';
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
  const wait2 = (ms) => new Promise((r) => setTimeout(r, ms));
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
      const e = new Error((j && (j.error?.message || j.message)) || 'Something went wrong. Try again in a minute.');
      e.code = (j && (j.error?.code || j.code)) || String(r.status);
      e.status = r.status;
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

  const stay = () => ({
    checkIn: S.in,
    checkOut: S.out,
    adults: +S.adults,
    childAges: Array.from(S.ages || [])
      .slice(0, +S.kids)
      .map(Number),
    rooms: +S.rooms,
  });
  const isLive = () => true;
  const FLIGHT = /^[A-Z0-9]{2}\s?\d{1,4}[A-Z]?$/i;
  const flight = () => ((document.getElementById('d-flight') || {}).value || '').trim();
  // The same bag sizes as the transfer page (Del's luggage rule: number and size of every bag).
  const BAGS = [
    ['cabin', 'Cabin', '55 × 40 × 23 cm'],
    ['medium', 'Medium', '68 × 45 × 28 cm'],
    ['large', 'Large', '78 × 52 × 31 cm'],
    ['xl', 'Extra large', 'Over 78 × 52 × 31 cm'],
  ];
  const bags = { cabin: 0, medium: 0, large: 0, xl: 0 };

  /* ---------- the flight number, under "Bring me from the airport" ---------- */
  // The design redraws every .fv-counter as one of its own, so the bag counters use their own class with the same look.
  function copyCounterLook() {
    const css = [];
    for (const sh of document.styleSheets) {
      let rules;
      try {
        rules = sh.cssRules;
      } catch {
        continue;
      }
      for (const r of rules) if (r.cssText && r.cssText.includes('.fv-counter')) css.push(r.cssText.replaceAll('.fv-counter', '.bag-counter'));
    }
    const st = document.createElement('style');
    st.textContent = css.join('\n');
    document.head.append(st);
  }

  function flightField() {
    const sw = document.getElementById('d-car');
    if (!sw || document.getElementById('d-flight')) return;
    const box = document.createElement('div');
    box.id = 'flightbox';
    box.innerHTML =
      '<div class="fv-control"><label class="fv-label" for="d-flight">Flight number</label>' +
      '<input class="fv-input" id="d-flight" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="J2 8" aria-describedby="e-flight"></div>' +
      '<p class="fv-error msg" id="e-flight" role="alert" hidden></p>' +
      '<fieldset class="bags15" style="border:0;margin:12px 0 0;padding:0"><legend style="padding:0;margin:0 0 4px;font-weight:650">Your bags, every one, so the driver knows they fit</legend>' +
      BAGS.map(
        ([k, name, size]) =>
          `<div class="fv-row"><b id="g-${k}">${name}<small style="display:block;font-weight:400">${size}</small></b>` +
          `<div class="bag-counter" role="group" aria-labelledby="g-${k}" data-bag="${k}">` +
          `<button type="button" data-d="-1" aria-label="One ${name.toLowerCase()} bag less" disabled><svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12 H19"/></svg></button>` +
          `<output aria-live="polite">0</output>` +
          `<button type="button" data-d="1" aria-label="One ${name.toLowerCase()} bag more"><svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12 H19 M12 5 V19"/></svg></button></div></div>`,
      ).join('') +
      '<p class="fv-note">One backpack or handbag each is free and need not be counted. Your name and phone go to the driver.</p></fieldset>';
    sw.closest('label').after(box);
    copyCounterLook();
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bag] button');
      if (!b) return;
      e.stopPropagation(); // the design's own counter handler is for its counters only
      const k = b.parentElement.dataset.bag;
      bags[k] = Math.max(0, Math.min(9, bags[k] + +b.dataset.d));
      b.parentElement.querySelector('output').textContent = bags[k];
      b.parentElement.querySelector('[data-d="-1"]').disabled = bags[k] === 0;
      b.parentElement.querySelector('[data-d="1"]').disabled = bags[k] === 9;
    });
    const show = () => {
      box.hidden = !sw.checked;
      document.getElementById('d-flight').required = sw.checked;
    };
    sw.addEventListener('change', show);
    show();
  }
  flightField();
  addEventListener(
    'submit',
    (e) => {
      if (e.target.id !== 'f21' || !S.car) return;
      const m = document.getElementById('e-flight');
      if (FLIGHT.test(flight())) {
        if (m) m.hidden = true;
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (m) {
        m.textContent = 'Type the flight number, like J2 8 or TK 334, so the driver can follow it.';
        m.hidden = false;
      }
      document.getElementById('d-flight')?.focus();
    },
    true,
  );
  const phone = () => {
    const p = (S.phone || '').replace(/[()-]/g, ' ').replace(/\s+/g, ' ').trim();
    return /^\+[0-9 ]{7,18}$/.test(p) ? p : undefined;
  };

  /* ---------- ask for a better price ---------- */
  addEventListener(
    'submit',
    (e) => {
      if (e.target.id !== 'fask') return;
      const before = S.ask;
      setTimeout(async () => {
        if (!S.ask || S.ask === before) return; // the design found an error in the form
        try {
          await session();
          const r = await call(
            'POST',
            '/api/v1/hotels/price-requests',
            { stay: stay(), items: S.ask.l.map((q) => ({ hotelId: q.id, room: q.room, rate: q.k })), ...(wants() ? { wants: wants() } : {}) },
            key(),
          );
          L.ask = r.id;
          keep();
        } catch (err) {
          toast(err.message);
        }
      }, 0);
    },
    true,
  );

  /* ---------- wishes sent with the request, and the room size filter (ADR 0033) ---------- */
  // The hotels see what the traveller chose in the filters: stars, room size, beds, breakfast, free cancellation,
  // sea view, facilities and areas. Only what was chosen is sent.
  function wants() {
    const f = S.f || {};
    const w = {};
    if (f.st?.length) w.stars = f.st.map(Number);
    if (L.size) w.minRoomM2 = L.size;
    if (f.bed === 'big' || f.bed === 'twin') w.beds = f.bed;
    if (f.meal) w.breakfast = true;
    if (f.cancel || f.desk) w.freeCancellation = true;
    if (f.sea) w.seaView = true;
    if (f.fac?.length) w.facilities = [...f.fac];
    if (f.ar?.length) w.areas = [...f.ar];
    return Object.keys(w).length ? w : null;
  }

  // Room size: a filter like the page's own, placed after "Beds". Each room's size is the page's ROOMS[stars][i][4].
  const SIZES = [20, 25, 30, 40];
  if (typeof L.size !== 'number' || !SIZES.includes(L.size)) L.size = 0;
  const sizeOk = (r) => !L.size || r[4] >= L.size;
  if (typeof best === 'function' && typeof ROOMS !== 'undefined' && typeof rates === 'function' && typeof fits === 'function') {
    // The page's best(), with the room size wish added: the cheapest room that fits everyone and every filter.
    best = function (h, f = S.f) {
      let b = null;
      for (const r of ROOMS[h.st])
        if (sizeOk(r) && fits(r) && (!f.bed || (f.bed === 'twin') === (r[0] === 'twin')))
          for (const o of rates(h, r)) if ((!f.meal || o.meal) && (!(f.cancel || f.desk) || o.cancel) && (!b || o.p < b.p)) b = { ...o, r };
      return b;
    };
  }
  const countAt = (v) => {
    const was = L.size;
    L.size = v;
    try {
      return typeof found === 'function' ? found().length : 0;
    } finally {
      L.size = was;
    }
  };
  function sizeBox() {
    const box = document.getElementById('filters');
    if (!box || typeof found !== 'function') return;
    let fs = document.getElementById('live-size');
    if (!fs) {
      fs = document.createElement('fieldset');
      fs.className = 'fg';
      fs.id = 'live-size';
      const beds = [...box.querySelectorAll('fieldset')].find((x) => x.querySelector('[data-f="bed"]'));
      if (beds) beds.after(fs);
      else box.append(fs);
    }
    const opt = (v, text, n) =>
      `<label class="fo"><input type="radio" name="f-size" value="${v}" data-live-size${L.size === v ? ' checked' : ''}><span>${text}</span>${n === null ? '' : `<em>${n}</em>`}</label>`;
    fs.innerHTML =
      '<legend>Room size</legend>' + SIZES.map((v) => opt(v, `${v} m² or more`, countAt(v))).join('') + opt(0, 'Any size', null);
  }
  function sizeTexts() {
    if (!L.size) return;
    const fb = document.querySelector('[data-t="fbtn"]');
    if (fb) {
      const m = /\((\d+)\)/.exec(fb.textContent || '');
      fb.textContent = `Filters (${m ? Number(m[1]) + 1 : 1})`;
    }
    const sum = document.querySelector('[data-t="asksum"]');
    if (sum && !/filters you chose/.test(sum.textContent || '')) sum.textContent = (sum.textContent || '').replace(/\. They don/, ', and the filters you chose. They don');
  }
  if (typeof all === 'function') {
    const pageAll = all;
    all = function (...a) {
      const r = pageAll.apply(this, a);
      sizeBox();
      sizeTexts();
      return r;
    };
    if (typeof ACT.clear === 'function') {
      const clear = ACT.clear;
      ACT.clear = function (...a) {
        L.size = 0;
        keep();
        return clear.apply(this, a);
      };
    }
    addEventListener('change', (e) => {
      const i = e.target;
      if (!(i instanceof HTMLInputElement) || !i.hasAttribute('data-live-size')) return;
      L.size = Number(i.value) || 0;
      keep();
      try {
        boxed = null;
      } catch {
        /* the page has no map box */
      }
      all();
      try {
        if (mapOn) M.fit(found());
      } catch {
        /* no map */
      }
      document.querySelector(`#live-size input[value="${L.size}"]`)?.focus();
    });
    all();
  }

  async function lowerPrice(hotelId) {
    for (let i = 0; i < 30; i++) {
      const r = await call('GET', `/api/v1/hotels/price-requests/${L.ask}`);
      const a = r.answers.find((x) => x.hotel.id === hotelId);
      if (a && a.status === 'open') return a.id;
      if (a && a.status !== 'waiting') break;
      await wait2(500);
    }
    throw Object.assign(new Error('This lower price is not there any more. Book at the shown price, or ask again.'), { code: 'offer_gone' });
  }

  /* ---------- booking, when the payment step opens ---------- */
  let preparing = null;

  async function book() {
    const s = S.sel;
    await session();
    const priceOfferId = s.off ? await lowerPrice(s.id) : undefined;
    const r = await call(
      'POST',
      '/api/v1/hotels/bookings',
      {
        hotelId: s.id,
        room: s.room,
        rate: s.k,
        stay: stay(),
        payAtHotel: S.how === 'desk' && !!s.cancel && !!get(s.id).desk,
        ...(priceOfferId ? { priceOfferId } : {}),
        expectedTotal: s.price,
        guestName: (S.name || '').trim(),
        ...(phone() ? { guestPhone: phone() } : {}),
        ...(S.email ? { guestEmail: S.email.trim() } : {}),
        ...(S.car ? { airportCar: { flight: flight(), luggage: { ...bags, special: [] } } } : {}),
      },
      key(),
    );
    L.booking = r.booking.id;
    L.payment = r.payment.id;
    keep();
  }

  function prepare() {
    if (!S.sel) {
      preparing = null;
      return;
    }
    L.payment = null;
    preparing = book().catch((err) => {
      toast(err.message);
      if (['price_changed', 'offer_gone', 'offer_taken', 'offer_expired', 'room_not_available'].includes(err.code)) go(`hotel-${S.sel.id}`);
      else go('details');
      throw err;
    });
    preparing.catch(() => {});
  }

  const press = (outcome) =>
    fetch(`/pay/sandbox/${L.payment}`, { method: 'POST', body: new URLSearchParams({ outcome }), credentials: 'same-origin', redirect: 'manual' });
  const state = async () => (await call('GET', `/api/v1/hotels/bookings/${L.booking}`)).booking.status;
  const busy = (on) =>
    document.querySelectorAll('#pay [data-act], #waiting [data-act]').forEach((b) => {
      b.disabled = on;
      if (on) b.setAttribute('aria-busy', 'true');
      else b.removeAttribute('aria-busy');
    });

  async function live(fn, orig) {
    if (!isLive()) return orig();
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
    payno = ACT.payno,
    yes = ACT.yes,
    no = ACT.no;
  ACT.paid = () =>
    live(async () => {
      await press('succeeded');
      const st = await state();
      if (!['confirmed', 'waiting_hotel'].includes(st)) throw new Error('The payment did not go through. Try again.');
      if ((st === 'waiting_hotel') !== Boolean(wait())) throw new Error('Something went wrong. Look at your booking in My trips.');
    }, paid);
  ACT.payno = () =>
    live(async () => {
      await press('failed');
      L.payment = null; // a new try is a new booking
      keep();
    }, payno);

  /* ---------- the hotel's answer (sandbox) ---------- */
  ACT.yes = () =>
    live(async () => {
      await press('hotel_yes');
      if ((await state()) !== 'confirmed') throw new Error('The hotel did not answer in time. Look at similar hotels.');
    }, yes);
  ACT.no = () =>
    live(async () => {
      await press('hotel_no');
    }, no);

  /* ---------- steps ---------- */
  let last = location.hash;
  addEventListener('hashchange', () => {
    if (location.hash === '#pay' && last !== '#pay') prepare();
    last = location.hash;
  });
  if (location.hash === '#pay' && S.sel) prepare();

  /* ---------- side by side (ADR 0045) ---------- */
  // Del (2027-01-01): see every choice in full, compare, read reviews. Each hotel already opens in full with its
  // reviews; "Compare" on two or three hotels in the list shows them side by side above it, with a way into each.
  const CMPH = [];
  const designCard = card;
  // eslint-disable-next-line no-global-assign
  card = function (h, ...a) {
    const html = designCard.call(this, h, ...a);
    const box = `<label class="ck10"><input type="checkbox" data-cmp-h="${h.id}" aria-label="Compare ${esc(h.name)}"${CMPH.includes(h.id) ? ' checked' : ''}> Compare</label>`;
    // Goes at the end of the card's text column, just before the design's price column (<div class="rt">). If a new
    // import changes that markup, the box is gone: hotel-agent.spec's compare step catches it.
    return html.replace(/<\/div>(\s*)<div class="rt">/, `${box}</div>$1<div class="rt">`);
  };
  function drawHotelCompare() {
    const ul = document.querySelector('#results [data-l="list"]');
    if (!ul) return;
    let box = document.getElementById('cmp10');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cmp10';
      box.setAttribute('aria-live', 'polite');
      ul.before(box);
    }
    const l = CMPH.map((id) => get(id)).filter((h) => h && best(h));
    if (l.length < 2) return void (box.innerHTML = CMPH.length ? '<p class="fv-help">Tick “Compare” on one more hotel to see them side by side.</p>' : '');
    const bs = l.map((h) => best(h)),
      lo = Math.min(...bs.map((b) => total(b.p))),
      hi = Math.max(...l.map((h) => h.score)),
      row = (t, f) => `<tr><th scope="row">${t}</th>${l.map((h, i) => `<td${f(h, bs[i])[1] ? ' class="best"' : ''}>${f(h, bs[i])[0]}</td>`).join('')}</tr>`;
    box.innerHTML = `<h2 class="h3">Side by side</h2><div class="tw10"><table><thead><tr><td></td>${l.map((h) => `<th scope="col"><a href="#hotel-${h.id}">${esc(h.name)}</a></th>`).join('')}</tr></thead><tbody>${row(`For ${plural(nights(), 'night')}`, (h, b) => [`${num(total(b.p))} AZN`, total(b.p) === lo])}${row('A night', (h, b) => [`${num(b.p)} AZN`])}${row('Stars', (h) => [`${h.st} stars`])}${row('Guests say', (h) => [`${h.score.toFixed(1)} from ${num(h.n)} reviews`, h.score === hi])}${row('Where', (h) => [`${AREA[h.area].t}, ${dist(h.d)} from Fountain Square`])}${row('Room', (h, b) => [esc(b.r[1])])}${row('Breakfast', (h, b) => [b.meal ? 'included' : 'not included'])}${row('Free to cancel', (h, b) => [b.cancel && freeDay() ? `until ${dm(freeDay())}` : 'no'])}${row('Pay at the hotel', (h) => [h.desk ? 'yes' : 'no'])}${row('Confirmed', (h) => [h.now ? 'at once' : 'within 30 minutes'])}${row('', (h) => [`<a class="fv-btn fv-btn--primary fv-btn--sm" href="#hotel-${h.id}">See rooms and reviews</a>`])}</tbody></table></div><button class="fv-btn fv-btn--outline fv-btn--sm" type="button" data-cmp-clear>Clear the comparison</button>`;
  }
  document.addEventListener('change', (e) => {
    const c = e.target.closest && e.target.closest('[data-cmp-h]');
    if (!c) return;
    const id = c.dataset.cmpH;
    const i = CMPH.indexOf(id);
    if (c.checked && i < 0) {
      if (CMPH.length >= 3) {
        c.checked = false;
        return toast('You can compare up to 3 hotels');
      }
      CMPH.push(id);
    } else if (!c.checked && i >= 0) CMPH.splice(i, 1);
    drawHotelCompare();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('[data-cmp-clear]')) return;
    CMPH.length = 0;
    document.querySelectorAll('[data-cmp-h]').forEach((i) => (i.checked = false));
    drawHotelCompare();
  });
  const st10 = document.createElement('style');
  st10.textContent =
    '.ck10{display:flex;align-items:center;gap:10px;min-height:44px;margin-top:8px;cursor:pointer;font:500 15px/22px var(--font-sans)}.ck10 input{width:22px;height:22px;margin:0;accent-color:var(--ink)}#cmp10{margin:0 0 24px}#cmp10 .fv-btn--outline{margin-top:12px}.tw10{overflow-x:auto;margin-top:12px;border-radius:24px;background:var(--surface-raised);box-shadow:var(--soft-panel)}.tw10 table{width:100%;border-collapse:collapse;font:400 15px/22px var(--font-sans)}.tw10 th,.tw10 td{padding:12px 16px;text-align:left;vertical-align:top;border-top:1px solid var(--line)}.tw10 thead th,.tw10 thead td{border-top:0;font-weight:650}.tw10 tbody th{color:var(--ink-muted);font-weight:500}.tw10 .best{font-weight:650}';
  document.head.append(st10);
  addEventListener('hashchange', () => setTimeout(drawHotelCompare));
  all();
  setTimeout(drawHotelCompare);
})();
