/*
 * Connects the agreed trip planner (W35) to Ride2Room's API (ADR 0026).
 *
 * The design keeps its look and its own screens. This script adds the real step at the moment the design has it:
 * "Get offers for all" (#ask, then #sent) signs the traveller in with an email code and sends the whole plan to
 * POST /api/v1/trips: every car ride and day out to drivers, every night in Baku to Baku's hotels. Hotels in other
 * towns are not on Ride2Room yet, and the page says so instead of "waiting for the first offer".
 *
 * It runs after the design's own script and uses its globals: S, L, T, go, toast, all, asks, legs, CITY, plural, esc.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof L === 'undefined' || typeof legs !== 'function') return;
  document.documentElement.dataset.live = 'on';
  const $ = (s) => document.querySelector(s);
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  const HOTELS_ON_SITE = new Set(['baku']);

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

  /* ---------- the plan as the API takes it ---------- */
  const isoPlus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  function tripInput() {
    const arrive = []; // the day of arriving at each stop
    let n = 0;
    S.stops.forEach((s) => {
      arrive.push(isoPlus(S.day, n));
      n += s.n;
    });
    const rides = legs(S)
      .filter((x) => x.l.m === 'car')
      .map((x) => ({ from: x.a, to: x.b, day: x.i < S.stops.length ? arrive[x.i] : isoPlus(S.day, n), k: 'r' + x.i }));
    const dayTrips = [];
    S.stops.forEach((s, i) =>
      (s.do || []).forEach((k) => {
        const d = (CITY[s.c].d || [])[k];
        if (d && d[2] === 'car') dayTrips.push({ town: s.c, day: isoPlus(arrive[i], s.n ? 1 : 0), what: String(d[0]).slice(0, 80) });
      }),
    );
    // A driver for a planned day inside a town (the "day by day" pages): the day's places, start time and hours.
    if (typeof dayP === 'function' && typeof sched === 'function') {
      const p = typeof norm === 'function' ? norm(S) : S;
      const hhmm = (m) => {
        const t = Math.round(m); // round first, so 599.7 is 10:00 and never 09:60
        return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      };
      p.stops.forEach((s, i) =>
        (s.dd || []).forEach((places, j) => {
          const e = sched(p, i, j);
          if (!dayP(p, i, j, e)) return;
          const names = places.map((k) => (CITY[s.c].d[k] || [])[0]).filter(Boolean).join(', ');
          const need = Math.ceil(e.hrs || 0);
          const hours = [2, 4, 8, 10].find((h) => h >= need) || 10;
          // Longer than 10 hours is asked as 10, and the note says so, so the company knows the day plans more.
          const what = `${need > 10 ? `10 h asked, the day plans ${need} h. ` : ''}Driver for the day: ${names}`.slice(0, 80);
          dayTrips.push({ town: s.c, day: isoPlus(arrive[i], j), at: hhmm(Math.max(360, Math.min(1320, e.st || 600))), hours, outsideCity: false, what, k: `d${i}.${j}` });
        }),
      );
    }
    // A day out by car on a planned day (the plan's "t" parts): a car for the day, leaving the town.
    if (typeof norm === 'function') {
      const p = norm(S);
      p.stops.forEach((s, i) =>
        (s.dd || []).forEach((places, j) =>
          places.forEach((q) => {
            const d = (CITY[s.c].d || [])[q];
            if (d && d[2] === 'car') dayTrips.push({ town: s.c, day: isoPlus(arrive[i], j), what: String(d[0]).slice(0, 80), at: '09:30', k: `t${i}.${j}` });
          }),
        ),
      );
    }
    const stays = S.stops
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.n && s.h !== 'own')
      .map(({ s, i }) => ({ town: s.c, checkIn: arrive[i], checkOut: isoPlus(arrive[i], s.n), level: s.h || 'mid', rooms: Math.min(4, Math.max(1, S.rooms || Math.ceil(S.adults / 2))), k: 'h' + i }));
    const [car, level] = (S.cls || 'sedan.economy').split('.');
    const b = S.nobag ? {} : S.bags;
    const special = [
      ...Array.from({ length: b.stroller || 0 }, () => ({ kind: 'stroller' })),
      ...Array.from({ length: b.sport || 0 }, () => ({ kind: 'skis_golf' })),
    ];
    let addr;
    try {
      addr = typeof code === 'function' && typeof P === 'function' ? 'plan--' + code(P()) : undefined;
    } catch {
      addr = undefined;
    }
    return {
      ...(addr && /^plan--[A-Za-z0-9._~-]{1,800}$/.test(addr) ? { addr } : {}),
      adults: S.adults,
      children: S.kids,
      car,
      level,
      luggage: { cabin: b.cabin || 0, medium: b.medium || 0, large: b.large || 0, xl: b.xl || 0, special },
      rides,
      dayTrips,
      stays,
    };
  }

  /* ---------- signing in with an email code ---------- */
  function askCode(email) {
    return new Promise((resolve) => {
      let d = $('#code35');
      if (!d) {
        d = document.createElement('dialog');
        d.id = 'code35';
        d.setAttribute('aria-labelledby', 'h-code35');
        d.style.cssText = 'max-width:420px;width:calc(100% - 32px);border:0;border-radius:20px;padding:28px;box-shadow:0 20px 60px rgba(14,29,54,.25)';
        d.innerHTML =
          '<form method="dialog"><h2 class="h2" id="h-code35">Check your email</h2><p class="fv-help" data-c="to"></p>' +
          '<div class="fv-control" style="margin-top:16px"><label class="fv-label" for="code35-in">The 6-digit code</label>' +
          '<input class="fv-input" id="code35-in" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></div>' +
          '<p class="msg" data-c="err" hidden role="alert"></p>' +
          '<div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap"><button class="fv-btn fv-btn--primary" value="ok">Send the requests</button>' +
          '<button class="fv-btn fv-btn--outline" value="cancel" formnovalidate>Not now</button></div></form>';
        document.body.append(d);
      }
      d.querySelector('[data-c=to]').textContent = `We sent a code to ${email}. It signs you in, so the offers wait in your trips.`;
      const input = d.querySelector('#code35-in');
      input.value = '';
      d.querySelector('[data-c=err]').hidden = true;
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

  /* ---------- the sent page tells what really happened ---------- */
  let sent = null; // the trip as the server answered, or { sending: true }
  const designWaits = L.waits;
  L.waits = function () {
    if (!sent) return designWaits.call(this);
    if (sent.sending) return '<li><i></i><div><b>Sending your requests</b><span>One moment.</span></div></li>';
    const t = sent;
    const rides = t.rides.filter((r) => r.kind === 'transfer');
    const days = t.rides.filter((r) => r.kind === 'hourly');
    const offers = (l) => l.reduce((a, r) => a + r.offers, 0);
    const line = (b, s) => `<li><i></i><div><b>${esc(b)}</b><span>${esc(s)}</span></div></li>`;
    return [
      rides.length && line(`Drivers, ${plural(rides.length, 'ride')}`, offers(rides) ? `${plural(offers(rides), 'offer')} so far` : 'Waiting for the first offer'),
      ...t.stays.map((s) =>
        s.status === 'asked'
          ? line(`Hotels in ${s.town}`, s.answers ? `${plural(s.answers, 'answer')} so far` : 'Waiting for the first offer')
          : line(`Hotels in ${s.town}`, 'No hotels there are on Ride2Room yet. Your nights are kept with the trip.'),
      ),
      days.length && line(`Drivers for ${plural(days.length, 'day trip')}`, offers(days) ? `${plural(offers(days), 'offer')} so far` : 'Waiting for the first offer'),
      // Each ride with offers opens on the transfer page, where the traveller compares, chooses and pays (ADR 0031).
      ...t.rides
        .filter((r) => r.offers > 0 && r.status === 'open')
        .map(
          (r) =>
            `<li><i></i><div><b>${esc(r.kind === 'hourly' ? `Day with a driver, ${r.pickupAt.slice(0, 10)}` : `${r.from} to ${r.to}`)}</b><span><a class="fv-link" href="/baku/transfers?request=${encodeURIComponent(r.requestId)}">See ${plural(r.offers, 'offer')} and choose</a></span></div></li>`,
        ),
    ]
      .filter(Boolean)
      .join('');
  };
  // Before sending: towns without hotels on Ride2Room say so on the check page too.
  const designSends = L.sends;
  L.sends = function () {
    let html = designSends.call(this);
    for (const s of asks().bed)
      if (!HOTELS_ON_SITE.has(s.c)) {
        const name = CITY[s.c].t;
        html = html.replace(new RegExp(`(<b>Hotels in ${name}</b><span>)[^<]*`), `$1No hotels there on Ride2Room yet: we keep your nights with the trip`);
      }
    return html.replace('One request, so one driver can take the whole way', 'Every ride goes to drivers, with the whole trip in the note');
  };
  const designT = T;
  // eslint-disable-next-line no-global-assign
  T = function (...a) {
    const t = designT.apply(this, a);
    if (sent && !sent.sending) {
      const n = sent.rides.length + sent.stays.filter((s) => s.status === 'asked').length;
      t.senthead = `${plural(n, 'request')} sent${S.name ? ', ' + esc(S.name.trim().split(/\s+/)[0]) : ''}`;
      t.sentsub = `Offers come into <a class="fv-link" href="/account#trips">your trips</a>, ride by ride. You pay nothing until you choose. Trip ${esc(sent.ref)}.`;
    } else if (sent && sent.sending) {
      t.senthead = 'Sending your requests';
      t.sentsub = 'One moment.';
    }
    return t;
  };

  let timer = 0;
  async function follow() {
    clearTimeout(timer);
    if (!sent || sent.sending || !location.hash.startsWith('#sent')) return;
    try {
      sent = (await call('GET', `/api/v1/trips/${sent.id}`)).trip;
      all();
    } catch {
      /* try again on the next tick */
    }
    timer = setTimeout(follow, 20000);
  }

  // "Get offers for all": the design checks the form and moves to #sent; then the real requests go out.
  const form = $('#fask');
  if (form)
    form.addEventListener('submit', async () => {
      if (S.st !== 'sent' || (sent && sent.sending)) return;
      sent = { sending: true };
      all();
      try {
        if (!(await signIn(S.email))) {
          sent = null;
          S.st = '';
          all();
          go('ask');
          return toast('Nothing was sent. Sign in with the code to send the requests.');
        }
        const r = await call('POST', '/api/v1/trips', tripInput(), key());
        sent = r.trip;
        liveTrip = r.trip.id;
        remember(liveTrip);
        all();
        follow();
        loadOffers();
      } catch (e) {
        sent = null;
        S.st = '';
        all();
        go('ask');
        toast(e.message);
      }
    });
  addEventListener('hashchange', follow);

  /* ---------- offers on the plan itself (ADR 0040) ---------- */
  // Each part's real offers come from GET /api/v1/trips/{id}/offers into window.PLAN_OFFERS; the traveller's choices come
  // back as 'plan:do' events. The trip sent from this plan is remembered on this device, by the plan's own address.
  const TRIP_KEY = 'r2r.trips';
  const remembered = () => {
    try {
      return JSON.parse(localStorage.getItem(TRIP_KEY) || '{}');
    } catch {
      return {};
    }
  };
  const remember = (id) => {
    try {
      const m = remembered();
      m.last = id;
      localStorage.setItem(TRIP_KEY, JSON.stringify(m));
    } catch {
      /* private mode: the trip still opens from "My trips" */
    }
  };
  let liveTrip = new URLSearchParams(location.search).get('trip') || '';
  let offersTimer = 0;
  async function loadOffers() {
    clearTimeout(offersTimer);
    if (!liveTrip || typeof PLAN_API === 'undefined') return;
    try {
      const x = await call('GET', `/api/v1/trips/${encodeURIComponent(liveTrip)}/offers`);
      if (S.st !== 'sent' && S.st !== 'booked') S.st = 'sent';
      const o = S.of || (S.of = { pick: {}, done: {}, skip: {}, ended: {}, way: '', wdone: '', late: 0 });
      for (const [k, id] of Object.entries(x.done || {})) {
        o.done[k] = id;
        delete o.pick[k];
      }
      if (x.wdone) {
        o.wdone = x.wdone;
        o.way = '';
      }
      // Hotel pictures: our own hotel photos, by hotel.
      for (const list of Object.values(x.parts || {})) for (const h of list) if (h.hotelId) h.im = HOTEL_PHOTO[h.hotelId] ? `/assets/hotels/p/h-${HOTEL_PHOTO[h.hotelId]}-s.avif` : '';
      if (x.st === 'booked') S.st = 'booked';
      PLAN_API.live({ parts: x.parts || {}, none: x.none || {}, way: x.way || [] });
    } catch (e) {
      if (e.status === 404 || e.status === 401) liveTrip = '';
    }
    if (liveTrip && !document.hidden) offersTimer = setTimeout(loadOffers, 20000);
  }
  const HOTEL_PHOTO = {
    fountain: '14025032',
    'fig-tree': '40665020',
    harbour: '35857662',
    lantern: '40665020',
    acacia: '33753444',
    boulevard: '15692774',
    'white-quay': '41481314',
    'stone-gate': '31467541',
    gallery: '6434587',
    'north-wind': '31609726',
    pier: '14746040',
    caravan: '33389169',
    'new-harbour': '6466290',
  };
  document.addEventListener('visibilitychange', () => !document.hidden && loadOffers());

  function askPhone() {
    return new Promise((resolve) => {
      let d = $('#phone35');
      if (!d) {
        d = document.createElement('dialog');
        d.id = 'phone35';
        d.setAttribute('aria-labelledby', 'h-phone35');
        d.style.cssText = 'max-width:420px;width:calc(100% - 32px);border:0;border-radius:20px;padding:28px;box-shadow:0 20px 60px rgba(14,29,54,.25)';
        d.innerHTML =
          '<form method="dialog"><h2 class="h2" id="h-phone35">Who travels</h2><p class="fv-help">The drivers and hotels see this name and phone once you have paid.</p>' +
          '<div class="fv-control" style="margin-top:16px"><label class="fv-label" for="phone35-n">Name</label><input class="fv-input" id="phone35-n" autocomplete="name" maxlength="80" required minlength="2"></div>' +
          '<div class="fv-control" style="margin-top:12px"><label class="fv-label" for="phone35-p">Phone with country code</label><input class="fv-input" id="phone35-p" type="tel" autocomplete="tel" maxlength="20" placeholder="+44 7700 900123" required pattern="\\+[0-9 ]{7,18}"></div>' +
          '<div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap"><button class="fv-btn fv-btn--primary" value="ok">Go to payment</button>' +
          '<button class="fv-btn fv-btn--outline" value="cancel" formnovalidate>Not now</button></form>';
        document.body.append(d);
      }
      d.querySelector('#phone35-n').value = S.name || '';
      d.onclose = () => resolve(d.returnValue === 'ok' ? { passengerName: d.querySelector('#phone35-n').value.trim(), passengerPhone: d.querySelector('#phone35-p').value.trim() } : null);
      d.showModal();
    });
  }

  let booking = false;
  document.addEventListener('plan:do', async (e) => {
    const d = e.detail || {};
    if (!liveTrip) return;
    if (d.do === 'mytrips') return void (location.href = '/account#trips');
    if (d.do === 'unask') {
      // The traveller closes every open request of the trip to change the plan; the offers end with them.
      try {
        const t = (await call('GET', `/api/v1/trips/${encodeURIComponent(liveTrip)}`)).trip;
        for (const r of t.rides.filter((x) => x.status === 'open')) await call('POST', `/api/v1/transfers/requests/${encodeURIComponent(r.requestId)}/cancel`, {}, key()).catch(() => null);
      } catch {
        /* the requests end by themselves when their time passes */
      }
      liveTrip = '';
      sent = null;
      window.PLAN_OFFERS = { parts: {} };
      return;
    }
    if (d.do !== 'book' || booking) return;
    const who = await askPhone();
    if (!who) return;
    booking = true;
    const o = S.of || {};
    const way = d.way || null;
    const covered = new Set(way ? Object.keys(((window.PLAN_OFFERS.way || []).find((w) => w.id === way) || {}).sh || {}) : []);
    const parts = (d.parts || []).filter((k) => !covered.has(k) && o.pick && o.pick[k]).map((k) => ({ k, id: o.pick[k] }));
    try {
      const r = await call('POST', `/api/v1/trips/${encodeURIComponent(liveTrip)}/book`, { parts, way, ...who }, key());
      location.href = r.continueUrl;
    } catch (err) {
      toast(err.message);
      loadOffers();
    } finally {
      booking = false;
    }
  });

  // Opened from "My trips" (?trip=<id>), or the last trip sent on this device: its offers come onto the plan.
  if (!liveTrip && remembered().last && S.st) liveTrip = remembered().last;
  if (liveTrip) loadOffers();

  // The design's note about its own preview, in the site's words.
  document.querySelectorAll('#sent .fv-help').forEach((n) => {
    if (/In this design/.test(n.textContent)) n.textContent = 'The first offers usually come within minutes, hotels within 2 hours. They appear in your plan, part by part.';
  });

  // The design's "show it booked" is a preview of a later step: not on the real site.
  const hideBook = () => document.querySelectorAll('[data-act=book]').forEach((b) => (b.hidden = true));
  hideBook();
  new MutationObserver(hideBook).observe(document.body, { childList: true, subtree: true });
})();
