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
  L.offers = function () {
    if (!R.booking || R.booking.mode !== 'private') return designOffers.call(this);
    const o = S.o;
    if (!o) return '';
    const t = get(o.t);
    return offers()
      .map((x) => {
        const c = x.company;
        const i = x.includes || {};
        const langs = (i.langs || []).join(', ');
        return `<li><h2>${esc(c.name)}</h2><p class="rt13">${c.rating ? `${c.rating} of 5, ${c.tours} tours` : 'New on Ride2Room'}</p><p class="pr13">${az(x.price)}<small>for ${folk(o)}</small></p><dl><div><dt>Tickets</dt><dd>${i.tickets ? 'in the price' : `about ${t.out[0][1]} AZN each on the way`}</dd></div><div><dt>Food</dt><dd>${i.lunch ? 'lunch is in the price' : 'you pay where you eat'}</dd></div><div><dt>Car</dt><dd>${o.car === 'van' ? 'van' : 'SUV'}${i.carYear ? `, ${esc(String(i.carYear))}` : ''}</dd></div><div><dt>Guide speaks</dt><dd>${esc(langs.includes(o.lang) ? langs : [langs, o.lang].filter(Boolean).join(' and '))}</dd></div></dl>${i.note ? `<p class="w13">${esc(String(i.note))}</p>` : ''}<button class="fv-btn fv-btn--primary fv-btn--block" type="button" data-live-pick="${esc(x.id)}" aria-label="Choose ${esc(c.name)} for ${num(x.price)} AZN">Choose</button></li>`;
      })
      .join('');
  };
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
