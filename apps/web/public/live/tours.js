/*
 * Connects the approved tour pages (W13) to Ride2Room's API (ADR 0027).
 *
 * The design keeps its look and its own screens. This script adds the real step at the moment the design has it:
 * - Small group: "Pay" books the seats at the fixed price (as a guest if not signed in) and the payment step uses the
 *   test payment page's own answer.
 * - Private: "Ask tour companies" signs the traveller in with an email code and sends the request; the companies'
 *   real offers (the sample companies until real ones join) replace the design's, and "Choose" fixes the price.
 * - Cancelling and taking a request back go to the server too.
 *
 * It runs after the design's own script and uses its globals: S, L, T, ACT, CO, go, all, toast, plural, num, az, folk, get, esc.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof L === 'undefined' || typeof ACT === 'undefined') return;
  document.documentElement.dataset.live = 'on';
  const $ = (s) => document.querySelector(s);
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  const STORE = 'r2r-tour-live';
  let R = {}; // { booking, payment } for the tour in S.o
  try {
    R = JSON.parse(localStorage.getItem(STORE) || '{}') || {};
  } catch {
    R = {};
  }
  const keep = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(R));
    } catch {
      /* private mode */
    }
  };
  if (!S.o) R = {};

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
      throw e;
    }
    return j;
  }

  /* ---------- signing in ---------- */
  async function guest() {
    const s = await call('GET', '/api/auth/get-session').catch(() => null);
    if (s && s.user) return;
    await call('POST', '/api/auth/sign-in/anonymous', {});
  }
  function askCode(email) {
    return new Promise((resolve) => {
      let d = $('#code13');
      if (!d) {
        d = document.createElement('dialog');
        d.id = 'code13';
        d.setAttribute('aria-labelledby', 'h-code13');
        d.style.cssText = 'max-width:420px;width:calc(100% - 32px);border:0;border-radius:20px;padding:28px;box-shadow:0 20px 60px rgba(14,29,54,.25)';
        d.innerHTML =
          '<form method="dialog"><h2 class="h2" id="h-code13">Check your email</h2><p class="fv-help" data-c="to"></p>' +
          '<div class="fv-control" style="margin-top:16px"><label class="fv-label" for="code13-in">The 6-digit code</label>' +
          '<input class="fv-input" id="code13-in" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></div>' +
          '<div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap"><button class="fv-btn fv-btn--primary" value="ok">Send the request</button>' +
          '<button class="fv-btn fv-btn--outline" value="cancel" formnovalidate>Not now</button></div></form>';
        document.body.append(d);
      }
      d.querySelector('[data-c=to]').textContent = `We sent a code to ${email}. It signs you in, so the offers wait for you here and in your trips.`;
      const input = d.querySelector('#code13-in');
      input.value = '';
      d.onclose = () => resolve(d.returnValue === 'ok' ? input.value.trim() : null);
      d.showModal();
      input.focus();
    });
  }
  async function signIn(email) {
    const s = await call('GET', '/api/auth/get-session').catch(() => null);
    if (s && s.user && !s.user.isAnonymous) return true;
    await call('POST', '/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' });
    for (let i = 0; i < 3; i++) {
      const code = await askCode(email);
      if (!code) return false;
      try {
        await call('POST', '/api/auth/sign-in/email-otp', { email, otp: code });
        return true;
      } catch (e) {
        toast(e.code === 'INVALID_OTP' ? 'That code is not right. Look at the email again.' : e.message);
      }
    }
    return false;
  }

  /* ---------- the request as the API takes it ---------- */
  function input(o) {
    const b = o.bags || {};
    const n = ['cabin', 'medium', 'large', 'xl', 'stroller', 'sport'].reduce((s, k) => s + (b[k] || 0), 0);
    const bags = { cabin: b.cabin || 0, medium: b.medium || 0, large: b.large || 0, xl: b.xl || 0, stroller: b.stroller || 0, sport: b.sport || 0, none: n === 0 };
    const base = { tour: o.t, mode: o.mode, day: o.day, adults: o.adults, children: o.kids, bags, name: (o.name || '').trim(), email: (o.email || '').trim() };
    if (o.mode === 'group') return { ...base, expectedTotal: o.sum };
    const note = (S.note || '').trim();
    return { ...base, car: o.car, shift: o.at || 0, lang: o.lang, place: (o.place || '').trim(), ...(note ? { note: note.slice(0, 300) } : {}) };
  }

  /* ---------- sending: after the design checked the form and moved on ---------- */
  let sending = null;
  const form = $('#fask');
  if (form)
    form.addEventListener('submit', () => {
      const o = S.o;
      if (!o || o.st !== 'sent' || R.for === o) return;
      R = { for: o };
      sending = (async () => {
        try {
          if (o.mode === 'group') await guest();
          else if (!(await signIn(o.email))) {
            S.o = null;
            R = {};
            all();
            go('ask');
            toast('Nothing was sent. Sign in with the code to send the request.');
            return;
          }
          const r = await call('POST', '/api/v1/tours/bookings', input(o), key());
          R = { booking: r.booking, payment: r.payment ? r.payment.id : null };
          keep();
          all();
          follow();
        } catch (e) {
          S.o = null;
          R = {};
          keep();
          all();
          go(e.code === 'not_enough_seats' ? `tour-${o.t}` : 'ask');
          toast(e.message);
        } finally {
          sending = null;
        }
      })();
    });

  /* ---------- the companies' real offers ---------- */
  const offers = () => (R.booking && R.booking.offers ? R.booking.offers.filter((x) => x.status === 'open') : []);
  const designWaits = L.waits;
  L.waits = function () {
    if (!R.booking || R.booking.mode !== 'private') return designWaits.call(this);
    const got = new Map(offers().map((x) => [x.company.name, x]));
    const names = got.size ? [...got.keys()] : CO.map((c) => c.n);
    return names
      .map((n) => {
        const x = got.get(n);
        return `<li><i></i><div><b>${esc(n)}</b><span>${x ? `Answered: ${num(x.price)} AZN` : 'Looks at your day and answers with a price'}</span></div></li>`;
      })
      .join('');
  };
  const designOffers = L.offers;
  // Del (2027-01-01): before choosing, the traveller opens each offer in full, compares them, and reads what earlier
  // travellers wrote about the company (ADR 0045). Reviews load when an offer is opened; compare takes two or three.
  const CMP = new Set();
  const OPEN = new Set();
  const REVS = new Map();
  const langsOf = (x, o) => {
    const l = ((x.includes || {}).langs || []).join(', ');
    return l.includes(o.lang) ? l : [l, o.lang].filter(Boolean).join(' and ');
  };
  const rateLine = (c) => {
    const n = c.reviews ?? c.tours ?? 0;
    return c.rating ? `${c.rating} of 5 from ${plural(n, 'review')}` : n ? `New on Ride2Room, ${plural(n, 'review')} so far` : 'New on Ride2Room, no reviews yet';
  };
  const starsOf = (n) => `<span aria-label="${n} of 5 stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
  function revsHtml(cid) {
    const r = REVS.get(cid);
    if (!r || r === 'wait') return '<p class="rt13">Loading what travellers wrote…</p>';
    if (r === 'none') return '<p class="rt13">No reviews yet. This company is new on Ride2Room.</p>';
    const list = r.list || [];
    if (!list.length) return `<p class="rt13">${esc(rateLine({ rating: r.rating, reviews: r.reviews }))}. No written reviews yet.</p>`;
    return `<p class="rt13">${esc(rateLine({ rating: r.rating, reviews: r.reviews }))}. What travellers wrote after their tours:</p><ul class="rv13">${list
      .slice(0, 6)
      .map((v) => `<li>${starsOf(v.stars)}${v.text ? `<p>${esc(v.text)}</p>` : ''}${v.answer ? `<p class="an13"><b>The company answered:</b> ${esc(v.answer)}</p>` : ''}<span>${esc([v.by, (v.tags || []).join(', ')].filter(Boolean).join(' · '))}${v.sample ? ', sample review' : ''}</span></li>`)
      .join('')}</ul>`;
  }
  async function loadRevs(cid) {
    if (REVS.has(cid) && REVS.get(cid) !== 'wait') return;
    REVS.set(cid, 'wait');
    try {
      REVS.set(cid, await call('GET', `/api/v1/companies/${encodeURIComponent(cid)}/reviews?limit=6`));
    } catch {
      REVS.set(cid, 'none');
    }
    document.querySelectorAll(`[data-live-revs="${CSS.escape(cid)}"]`).forEach((d) => (d.innerHTML = revsHtml(cid)));
  }
  L.offers = function () {
    if (!R.booking || R.booking.mode !== 'private') return designOffers.call(this);
    const o = S.o;
    if (!o) return '';
    const t = get(o.t);
    return offers()
      .map((x) => {
        const c = x.company;
        const i = x.includes || {};
        const cmp = CMP.has(x.id);
        return `<li id="offer-${esc(x.id)}"><h2>${esc(c.name)}</h2><p class="rt13">${esc(rateLine(c))}</p><p class="pr13">${az(x.price)}<small>for ${folk(o)}</small></p><dl><div><dt>Tickets</dt><dd>${i.tickets ? 'in the price' : `about ${t.out[0][1]} AZN each on the way`}</dd></div><div><dt>Food</dt><dd>${i.lunch ? 'lunch is in the price' : 'you pay where you eat'}</dd></div><div><dt>Car</dt><dd>${o.car === 'van' ? 'van' : 'SUV'}${i.carYear ? `, ${esc(String(i.carYear))}` : ''}</dd></div><div><dt>Guide speaks</dt><dd>${esc(langsOf(x, o))}</dd></div></dl>${i.note ? `<p class="w13">${esc(String(i.note))}</p>` : '<p class="w13"></p>'}<details class="more13" data-live-more="${esc(c.id)}"${OPEN.has(x.id) ? ' open' : ''} data-offer="${esc(x.id)}"><summary>See the whole offer and reviews</summary><dl><div><dt>Price</dt><dd>${num(x.price)} AZN for the whole tour, ${folk(o)}</dd></div><div><dt>Open until</dt><dd>${esc(new Date(x.validUntil).toLocaleString('en-GB', { timeZone: 'Asia/Baku', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</dd></div><div><dt>Free to cancel</dt><dd>${esc(new Date(R.booking.freeCancelUntil).toLocaleString('en-GB', { timeZone: 'Asia/Baku', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</dd></div></dl><div data-live-revs="${esc(c.id)}">${revsHtml(c.id)}</div></details><label class="ck13"><input type="checkbox" data-live-cmp="${esc(x.id)}" aria-label="Compare ${esc(c.name)}"${cmp ? ' checked' : ''}> Compare</label><button class="fv-btn fv-btn--primary fv-btn--block" type="button" data-live-pick="${esc(x.id)}" aria-label="Choose ${esc(c.name)} for ${num(x.price)} AZN">Choose</button></li>`;
      })
      .join('');
  };
  // Side by side: two or three offers the traveller ticked, one column each, the lowest price marked.
  function drawCompare() {
    const ul = document.querySelector('#offers .of13');
    if (!ul) return;
    let box = document.getElementById('cmp13');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cmp13';
      box.setAttribute('aria-live', 'polite');
      ul.before(box);
    }
    const live = R.booking && R.booking.mode === 'private' && S.o;
    const all3 = live ? offers() : [];
    for (const id of [...CMP]) if (!all3.some((x) => x.id === id)) CMP.delete(id);
    const l = all3.filter((x) => CMP.has(x.id));
    if (!live || all3.length < 2) return void (box.innerHTML = '');
    if (l.length < 2) return void (box.innerHTML = `<p class="fv-help">Tick “Compare” on two or three offers to see them side by side.</p>`);
    const o = S.o,
      lo = Math.min(...l.map((x) => x.price)),
      row = (h, f) => `<tr><th scope="row">${h}</th>${l.map(f).join('')}</tr>`;
    box.innerHTML = `<h2 class="h3">Side by side</h2><div class="tw13"><table><thead><tr><td></td>${l.map((x) => `<th scope="col">${esc(x.company.name)}</th>`).join('')}</tr></thead><tbody>${row('Price', (x) => `<td${x.price === lo ? ' class="best"' : ''}>${num(x.price)} AZN</td>`)}${row('Rating', (x) => `<td>${esc(rateLine(x.company))}</td>`)}${row('Tickets', (x) => `<td>${(x.includes || {}).tickets ? 'in the price' : 'you pay on the way'}</td>`)}${row('Food', (x) => `<td>${(x.includes || {}).lunch ? 'lunch is in the price' : 'you pay where you eat'}</td>`)}${row('Car', (x) => `<td>${o.car === 'van' ? 'Van' : 'SUV'}${(x.includes || {}).carYear ? `, ${esc(String(x.includes.carYear))}` : ''}</td>`)}${row('Guide speaks', (x) => `<td>${esc(langsOf(x, o))}</td>`)}${row('', (x) => `<td><button class="fv-btn fv-btn--primary fv-btn--sm" type="button" data-live-pick="${esc(x.id)}" aria-label="Choose ${esc(x.company.name)} for ${num(x.price)} AZN">Choose</button></td>`)}</tbody></table></div>`;
  }
  document.addEventListener('change', (e) => {
    const c = e.target.closest && e.target.closest('[data-live-cmp]');
    if (!c) return;
    const id = c.dataset.liveCmp;
    if (c.checked && CMP.size >= 3) {
      c.checked = false;
      return toast('You can compare up to 3 offers');
    }
    if (c.checked) CMP.add(id);
    else CMP.delete(id);
    drawCompare();
  });
  document.addEventListener(
    'toggle',
    (e) => {
      const d = e.target;
      if (!d.matches || !d.matches('[data-live-more]')) return;
      if (d.open) {
        OPEN.add(d.dataset.offer);
        loadRevs(d.dataset.liveMore);
      } else OPEN.delete(d.dataset.offer);
    },
    true,
  );
  const st = document.createElement('style');
  st.textContent =
    '.more13{margin:0 0 12px}.more13 summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font:600 15px/22px var(--font-sans)}.more13 summary:focus-visible{outline:3px solid var(--focus);outline-offset:2px}.more13 dl{margin:4px 0 0}.rv13{margin:10px 0 0;padding:0;list-style:none}.rv13 li{display:block;padding:10px 0;border-top:1px solid var(--line);border-radius:0;background:none;box-shadow:none}.rv13 p{margin:4px 0}.rv13 span{color:var(--ink-muted);font:400 14px/20px var(--font-sans)}.an13{color:var(--ink-muted)}.ck13{display:flex;align-items:center;gap:10px;min-height:44px;margin:0 0 12px;cursor:pointer}.ck13 input{width:22px;height:22px;margin:0;accent-color:var(--ink)}#cmp13{margin:24px 0 0}.tw13{overflow-x:auto;margin-top:12px;border-radius:24px;background:var(--surface-raised);box-shadow:var(--soft-panel)}.tw13 table{width:100%;border-collapse:collapse;font:400 15px/22px var(--font-sans)}.tw13 th,.tw13 td{padding:12px 16px;text-align:left;vertical-align:top;border-top:1px solid var(--line)}.tw13 thead th,.tw13 thead td{border-top:0;font-weight:650}.tw13 tbody th{color:var(--ink-muted);font-weight:500}.tw13 .best{font-weight:650}';
  document.head.append(st);
  addEventListener('hashchange', () => setTimeout(drawCompare));
  setTimeout(drawCompare);
  const designFacts = L.bkfacts;
  L.bkfacts = function () {
    let html = designFacts.call(this);
    const o = S.o;
    if (o && o.mode === 'private' && R.company && CO[o.pick] && CO[o.pick].n !== R.company) html = html.replace(esc(CO[o.pick].n), esc(R.company));
    return html;
  };
  const designT = T;
  // eslint-disable-next-line no-global-assign
  T = function (...a) {
    const t = designT.apply(this, a);
    if (R.booking && R.booking.mode === 'private' && S.o) {
      const n = offers().length;
      t.offhead = `${plural(n, 'offer')} for your tour`;
      if (n) t.sentsub = `${esc(get(S.o.t).t)}: ${plural(n, 'company has', 'companies have')} answered. Booking ${esc(R.booking.ref)}.`;
      else t.sentsub = `${esc(get(S.o.t).t)}. The offers come within 6 hours, and you see them here and in <a class="fv-link" href="/account#trips">your trips</a>. Request ${esc(R.booking.ref)}.`;
    }
    return t;
  };
  // The design's "In this design: show the offers" opens the real offers once there are any.
  function offersLink() {
    const a = document.querySelector('#sent a[href="#offers"]');
    if (!a) return;
    const n = offers().length;
    a.hidden = !!R.booking && R.booking.mode === 'private' && !n;
    if (R.booking && R.booking.mode === 'private') a.textContent = n ? `See ${plural(n, 'offer')}` : 'See the offers';
  }

  let timer = 0;
  async function follow() {
    clearTimeout(timer);
    offersLink();
    if (!R.booking || R.booking.mode !== 'private' || !/^#(sent|offers)/.test(location.hash)) return;
    try {
      R.booking = (await call('GET', `/api/v1/tours/bookings/${R.booking.id}`)).booking;
      keep();
      all();
      offersLink();
      drawCompare();
    } catch {
      /* again on the next tick */
    }
    timer = setTimeout(follow, 20000);
  }
  addEventListener('hashchange', follow);

  // "Choose": the server fixes the price and opens the payment.
  document.addEventListener(
    'click',
    async (e) => {
      const b = e.target.closest && e.target.closest('[data-live-pick]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const x = offers().find((o) => o.id === b.dataset.livePick);
      if (!x || !R.booking) return;
      b.disabled = true;
      try {
        const r = await call('POST', `/api/v1/tours/bookings/${R.booking.id}/offers/${x.id}/choose`, undefined, key());
        R.booking = r.booking;
        R.payment = r.payment.id;
        R.company = x.company.name;
        keep();
        const i = CO.findIndex((c) => c.n === x.company.name);
        S.o.pick = i >= 0 ? i : 0;
        S.o.sum = r.payment.amount;
        all();
        go('pay');
      } catch (err) {
        toast(err.message);
        follow();
      } finally {
        b.disabled = false;
      }
    },
    true,
  );

  /* ---------- paying: the test payment page answers ---------- */
  const press = (outcome) => fetch(`/pay/sandbox/${R.payment}`, { method: 'POST', body: new URLSearchParams({ outcome }), credentials: 'same-origin', redirect: 'manual' });
  const busy = (on) =>
    document.querySelectorAll('#pay [data-act]').forEach((b) => {
      b.disabled = on;
      if (on) b.setAttribute('aria-busy', 'true');
      else b.removeAttribute('aria-busy');
    });
  async function live(fn, orig) {
    busy(true);
    try {
      if (sending) await sending;
      if (!R.payment || !R.booking) throw new Error('This booking is not ready. Go back and send it again.');
      await fn();
      orig();
    } catch (err) {
      if (err && err.message) toast(err.message);
    } finally {
      busy(false);
    }
  }
  const paid = ACT.paid,
    payno = ACT.payno,
    stop = ACT.stop,
    cancelyes = ACT.cancelyes;
  ACT.paid = () =>
    live(async () => {
      await press('succeeded');
      R.booking = (await call('GET', `/api/v1/tours/bookings/${R.booking.id}`)).booking;
      keep();
      if (R.booking.status !== 'paid') throw new Error('The payment did not go through. Try again.');
    }, paid);
  ACT.payno = () =>
    live(async () => {
      await press('failed');
      if (R.booking.mode === 'group') {
        // A new try is a new booking: these seats go back at once.
        await call('POST', `/api/v1/tours/bookings/${R.booking.id}/cancel`, undefined, key()).catch(() => null);
        R = {};
        keep();
      }
    }, payno);
  ACT.stop = async () => {
    if (R.booking) {
      try {
        await call('POST', `/api/v1/tours/bookings/${R.booking.id}/cancel`, undefined, key());
      } catch (e) {
        return toast(e.message);
      }
    }
    R = {};
    keep();
    stop();
  };
  ACT.cancelyes = async () => {
    if (R.booking) {
      try {
        const r = await call('POST', `/api/v1/tours/bookings/${R.booking.id}/cancel`, undefined, key());
        R = {};
        keep();
        $('#dcan').close();
        S.o = null;
        all();
        go('start--list');
        return toast(r.refund ? `Cancelled. ${num(r.refund)} AZN go back to your card` : 'Cancelled');
      } catch (e) {
        return toast(e.message);
      }
    }
    cancelyes();
  };

  follow();
})();
