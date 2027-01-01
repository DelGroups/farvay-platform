/*
 * Connects the approved transfer page to Ride2Room's booking API (ADR 0006).
 *
 * The approved design keeps its look and its own screens. This script only adds the real steps
 * at the moments the design already has them:
 *   - the email code (#f14)          -> sign in, then send the request to drivers
 *   - opening the payment step (#pay) -> hold the chosen offer for 15 minutes, start the payment
 *   - "The payment goes through/fails" -> the test payment gateway settles it
 *   - "Cancel" in the booking          -> the booking is cancelled, money back if free
 *   - the live trip page (#live)       -> the real driver's first name, car, plate and 4-digit code, and the ride's step
 * A return trip, stops and a car by the hour are real requests too (ADR 0024): companies price the whole trip.
 * Once a request is sent, the offers list shows the offers companies really sent, real companies included (ADR 0028).
 * Ride now is real too (ADR 0032): the nearest company takes the ride at the fixed price, then the traveller pays.
 * Parts the API does not have yet (codes, pay on site) keep the design's sample behaviour, and the page says so.
 *
 * It runs after the design's own script and uses its globals: S, ACT, go, toast, bad, cur, eff, CO, stage14.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof ACT === 'undefined') return;

  const KEY = 'farvay-live';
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
      /* private mode: the booking still works for this page view */
    }
  };
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s);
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

  /* ---------- what the API can book today ---------- */
  const COMPANIES = new Set(CO.map((c) => c.id));
  const NEEDS = { eng: 'english', big: 'big_item', pet: 'pet', chair: 'wheelchair' };
  const tripIsLive = () => S.mode === 'later' || S.mode === 'hour' || (S.offer === 'quick' && !!L.nowOffer);
  const payIsLive = () => tripIsLive() && (COMPANIES.has(S.offer) || svHas(S.offer) || (S.offer === 'quick' && !!L.nowOffer)) && !S.code && S.how !== 'site';

  // Every piece by size, as the page's luggage step collects it (lc cabin, lm medium, ll large, lx extra large; ip pram, iw wheelchair, is ski or golf, ib bike).
  function luggageInput() {
    const n = (v) => Math.max(0, Math.min(20, +v || 0));
    const many = (kind, v) => Array.from({ length: Math.min(5, n(v)) }, () => ({ kind }));
    const special = [...many('stroller', S.ip), ...many('wheelchair', S.iw), ...many('skis_golf', S.is), ...many('bike', S.ib)];
    if (S.oth && String(S.oth).trim()) special.push({ kind: 'other', note: String(S.oth).trim().slice(0, 80) });
    return { cabin: n(S.lc), medium: n(S.lm), large: n(S.ll), xl: n(S.lx), special: special.slice(0, 5) };
  }

  // The trip's shape as the page collects it: by the hour (S.hours, S.out), both ways (S.back, S.same), stops (S.stops).
  function shapeInput() {
    if (S.mode === 'hour') return { kind: 'hourly', hours: +S.hours || 2, outsideCity: !!S.out };
    const stops = (S.stops || []).filter((x) => x.at && String(x.at).trim().length > 1).map((x) => ({ at: String(x.at).trim().slice(0, 160), minutes: [15, 30, 60].includes(+x.min) ? +x.min : 30 }));
    return {
      kind: 'transfer',
      to: S.to.trim(),
      ...(stops.length ? { stops } : {}),
      ...(S.both && S.back ? { returnAt: `${S.back}:00+04:00`, sameDriverBack: !!S.same } : {}),
    };
  }

  function requestInput() {
    const c = eff();
    return {
      from: S.from.trim(),
      ...shapeInput(),
      pickupAt: `${S.when}:00+04:00`, // the page shows Baku time
      car: c.car,
      level: c.lvl,
      people: +S.people,
      bags: +S.bags,
      luggage: luggageInput(),
      childSeats: { baby: +S.seat0 || 0, toddler: +S.seat1 || 0, booster: +S.seat2 || 0 },
      needs: (S.wish || []).map((w) => NEEDS[w]).filter(Boolean),
      ...(S.flight && S.flight.trim() ? { flight: S.flight.trim().slice(0, 12) } : {}),
      ...(S.note && S.note.trim() ? { note: S.note.trim().slice(0, 500) } : {}),
      mode: 'offers',
    };
  }

  /* ---------- 1. email code: sign in, then send the request ---------- */
  let pass = false;
  addEventListener(
    'submit',
    async (e) => {
      if (e.target.id !== 'f14') return;
      if (pass) {
        pass = false;
        return; // the design's own handler goes on to the offers
      }
      if (stage14 === 'ask') {
        const mail = $('#r-mail').value.trim();
        if (/^\S+@\S+\.\S+$/.test(mail))
          call('POST', '/api/auth/email-otp/send-verification-otp', { email: mail, type: 'sign-in' }).catch((err) => toast(err.message));
        return; // the design shows the code field
      }
      const code = $('#r-code');
      if (!/^\d{6}$/.test(code.value)) return; // the design says the code has 6 digits
      e.preventDefault();
      e.stopImmediatePropagation();
      const b = $('#b14');
      b.disabled = true;
      b.setAttribute('aria-busy', 'true');
      try {
        try {
          await call('POST', '/api/auth/sign-in/email-otp', { email: S.email, otp: code.value });
        } catch (err) {
          bad(
            code,
            $('#m14'),
            err.status === 429
              ? 'Too many tries. Wait a minute, then try the code again.'
              : 'That code is not right, or it is older than 10 minutes. Check the email, or press Change to get a new one.',
          );
          return;
        }
        if (L.now) {
          await askNow(); // Ride now pressed while signed out (ADR 0032): ask the nearest driver now
          return;
        }
        L = { live: tripIsLive() };
        SV = null;
        svKey = '';
        svSince = 0;
        if (L.live) {
          const r = await call('POST', '/api/v1/transfers/requests', requestInput(), key());
          L.request = r.request ? r.request.id : r.id;
        }
        keep();
        pass = true;
        $('#f14').requestSubmit();
      } catch (err) {
        toast(err.message);
      } finally {
        b.disabled = false;
        b.removeAttribute('aria-busy');
      }
    },
    true,
  );

  /* ---------- 1b. the offers companies really sent (ADR 0028) ---------- */
  // Once the request is sent, the list, the offer page and the comparison show the offers on the server: the sample
  // companies' (with the design's own pictures and words, at the price they really sent) and real companies' offers.
  // A real company has no sample story: the page says it is new, shows its real reviews, and makes no claims for it.
  let SV = null; // { list, stillComing } from GET /requests/{id}/offers, only active offers
  let svKey = '';
  let svTimer = 0;
  let svShown = -1;
  const svOn = () => !!(SV && L.request && tripIsLive());
  // The page's addresses take letters, digits and _ only (#offer-caspian), so a company id with a dash gets an alias.
  const al = (id) => String(id).replace(/\W/g, '_');
  const svHas = (id) => !!(SV && SV.list.some((o) => al(o.company.id) === id));
  const designOffers = typeof offers === 'function' ? offers : null;
  const designSorted = typeof sorted === 'function' ? sorted : null;
  // What the page needs for a company it has no sample words for. No rides, driver or terminal are claimed.
  const PLAIN = { driver: 'Your driver', plate: '', lang: '', why: '', rides: 0, years: 0, ontime: null, set: 'light', bal: 0, term: false, no: [], sum: '', rev: [] };
  const rateNum = (x) => (typeof x.rate === 'number' ? x.rate : 0);
  // A company's own words go into the design's templates, some of which do not escape them (they were written for
  // the sample list). So a company's name and car model lose the characters HTML gives meaning to: company text is
  // data, never markup (agent-friendly SOP §4).
  const plainText = (v) => String(v).replace(/&/g, 'and').replace(/[<>"'`]/g, '').trim();
  function shape(o, design) {
    const base = design.find((d) => d.id === o.company.id);
    if (base) return { ...base, price: o.total, offerId: o.id };
    const e = eff();
    return {
      ...PLAIN,
      ...cls(e.car, e.lvl),
      k: [1, 1, 1],
      at: 0,
      id: al(o.company.id),
      companyId: o.company.id,
      offerId: o.id,
      plain: true,
      co: plainText(o.company.name),
      rate: o.company.rating == null ? 'New' : o.company.rating,
      n: o.company.reviews || 0,
      model: (o.car && o.car.model && plainText(o.car.model)) || 'A car of this class',
      price: o.total,
      // The company's own listed car, checked by the team (ADR 0048): only its real photos, never the sample gallery.
      photos: (o.car && Array.isArray(o.car.photos) ? o.car.photos : []).filter((x) => /^\/api\/v1\/transfers\/offers\/[\w-]+\/photos\/[\w-]+$/.test(x.url)),
    };
  }
  if (designOffers && designSorted) {
    offers = function () {
      const d = designOffers();
      if (!svOn() || !SV.list.length) return d; // the page's own texts need an offer to talk about until one comes
      return SV.list.map((o) => shape(o, d));
    };
    sorted = function () {
      if (!svOn()) return designSorted();
      if (!SV.list.length) return [];
      const o = offers();
      const low = Math.min(...o.map((x) => x.price));
      const b = +S.budget || 0;
      let pick = [...o].sort((x, y) => rateNum(y) - rateNum(x) || x.price - y.price)[0];
      const d = pick.price - low;
      let why = d > 0 ? `${d} AZN more than the cheapest, but rated ${pick.rate} by ${pick.n} travellers.` : rateNum(pick) ? 'The best rating, and no one is cheaper.' : 'The lowest price so far.';
      if (b && pick.price > b) {
        const in_ = o.filter((x) => x.price <= b).sort((x, y) => rateNum(y) - rateNum(x));
        if (in_.length) {
          pick = in_[0];
          why = `The best rated offer within your ${b} AZN.`;
        } else {
          pick = o.reduce((x, y) => (y.price < x.price ? y : x));
          why = `No offer is within your ${b} AZN yet. This one comes closest.`;
        }
      }
      pick.pick = true;
      pick.whyp = why;
      const score = (x) => rateNum(x) / 5 - x.price / low / 4;
      const by = { best: (x, y) => (y.pick ? 1 : 0) - (x.pick ? 1 : 0) || score(y) - score(x), low: (x, y) => x.price - y.price, top: (x, y) => rateNum(y) - rateNum(x) }[S.sort];
      return by ? o.sort(by) : o;
    };
  }
  if (typeof LIST === 'object' && LIST) {
    const designOfs = LIST.ofs;
    LIST.ofs = function (...a) {
      let h = designOfs.apply(this, a);
      if (!svOn()) return h;
      h = h.replace(/<li class="of more">[\s\S]*?<\/li>/, '');
      // A real company's car shows only its own checked photos (ADR 0048); without them, no gallery under its offer.
      for (const o of offers().filter((x) => x.plain)) {
        const own = (o.photos || []).slice(0, 2);
        const real = own.length
          ? `<button class="ph16" type="button" data-gal="${o.id}" aria-label="Photos of the car from ${o.co}">${own.map((x) => `<img src="${x.url}" width="240" height="180" loading="lazy" alt="">`).join('')}</button>`
          : '';
        h = h.replace(new RegExp(`<button class="ph16" type="button" data-gal="${o.id}"[\\s\\S]*?</button>`), real);
      }
      if (SV.stillComing && !(typeof ended === 'function' && ended()))
        h += '<li class="of more"><span class="fv-typing" aria-hidden="true"><i></i><i></i><i></i></span>Drivers are still answering</li>';
      return h;
    };
    const designOut = LIST.out18;
    // The offer page's big pictures: the company's own checked photos when it named a listed car (ADR 0048).
    LIST.out18 = function (...a) {
      const o = svOn() ? cur() : null;
      if (!o || !o.plain || !(o.photos || []).length) return designOut.apply(this, a);
      return o.photos
        .slice(0, 2)
        .map((x) => `<button type="button" data-gal="cur"><img loading="lazy" src="${x.url}" width="${Number(x.width) || 900}" height="${Number(x.height) || 675}" alt="${esc(x.name)}, ${esc(o.model)}"><span>${esc(x.name)}</span></button>`)
        .join('');
    };
    const designRev = LIST.rev18;
    LIST.rev18 = function (...a) {
      const o = svOn() ? cur() : null;
      if (!o || !o.plain) return designRev.apply(this, a);
      const list = REVS[o.id];
      if (!list) return '';
      if (!list.length) return '<li><p>No reviews yet. This company is new on Ride2Room.</p></li>';
      return list.map((r) => `<li><p>${esc(r.text || `${r.stars} of 5 stars`)}</p><span>${esc(r.by)}</span></li>`).join('');
    };
    const designCmp = LIST.cmp19;
    LIST.cmp19 = function (...a) {
      if (svOn() && !SV.list.length) return ''; // nothing to compare until an offer comes
      const h = designCmp.apply(this, a);
      return svOn() ? h.replace(/<td>0, null% on time<\/td>/g, '<td>New on Ride2Room</td>') : h;
    };
  }
  if (typeof gallery === 'function') {
    const designGallery = gallery;
    // eslint-disable-next-line no-global-assign
    gallery = function (id) {
      const o = svOn() ? (id === 'cur' ? cur() : [cur(), ...offers()].find((x) => x && x.id === id)) : null;
      if (!o || !o.plain) return designGallery.apply(this, [id]);
      const g = $('#gal');
      if (!g || !(o.photos || []).length) return;
      $('#galT').textContent = `The car, ${o.co}`;
      $('#galB').innerHTML =
        o.photos.map((x) => `<figure><img src="${x.url}" width="${Number(x.width) || 900}" height="${Number(x.height) || 675}" loading="lazy" alt="${esc(x.name)}, ${esc(o.model)}"><figcaption>${esc(x.name)}</figcaption></figure>`).join('') +
        '<p class="mu">Photos from the company, checked by Ride2Room.</p>';
      g.showModal();
      $('#galB').scrollTop = 0;
    };
  }
  if (typeof T === 'function') {
    const designT = T;
    T = function (...a) {
      const t = designT.apply(this, a);
      const o = svOn() ? cur() : null;
      if (!o || !o.plain) return t;
      t['o.rate'] = typeof o.rate === 'number' ? `${o.rate} from ${o.n} travellers` : o.n ? `New on Ride2Room, ${o.n} review${o.n > 1 ? 's' : ''} so far` : 'New on Ride2Room, no reviews yet';
      t['o.nums'] = 'New on Ride2Room';
      t['o.why'] = '';
      t['o.sum'] = o.n ? 'What travellers wrote after their rides:' : 'No reviews yet. This company is new on Ride2Room.';
      return t;
    };
  }
  if (typeof live16 === 'function') {
    const designLive16 = live16;
    live16 = function (...a) {
      designLive16.apply(this, a);
      if (!svOn() || (typeof arg !== 'undefined' && arg === 'none')) return;
      const n = SV.list.length;
      put($('[data-t=offtitle]'), n === 0 ? 'Asking drivers in Baku' : `${n} offer${n > 1 ? 's' : ''} for you`);
      $('#tools16').hidden = n < 2;
      const asked = $('[data-t=asked16]');
      if (asked && /companies asked/.test(asked.textContent)) put(asked, 'Companies in Baku asked');
      if (n !== svShown) {
        if (svShown >= 0 && n > svShown) $('#say16').textContent = `${n} offers now`;
        svShown = n;
      }
    };
  }
  // Real reviews of a real company, for its offer page (ADR 0025). None yet: the company is new.
  const REVS = {};
  async function loadReviews(o) {
    if (REVS[o.id]) return;
    try {
      const r = await call('GET', `/api/v1/companies/${encodeURIComponent(o.companyId)}/reviews`);
      REVS[o.id] = r.list;
    } catch {
      REVS[o.id] = []; // a new company has no public page yet
    }
    if (location.hash === `#offer-${o.id}`) put($('#rev18'), LIST.rev18());
  }
  async function loadOffers() {
    if (!L.request || !tripIsLive()) return;
    let r;
    try {
      r = await call('GET', `/api/v1/transfers/requests/${L.request}/offers`);
    } catch {
      return; // signed out or gone: the page keeps what it shows
    }
    const list = r.offers.filter((o) => o.status === 'active');
    const k = JSON.stringify([list.map((o) => [o.id, o.total, o.company.rating, o.company.reviews]), r.stillComing]);
    SV = { list, stillComing: !!r.stillComing };
    if (k === svKey) return;
    svKey = k;
    try {
      html16 = ''; // the design draws the list again
    } catch {
      /* an older design */
    }
    if (typeof all === 'function') all();
    onOffer();
  }
  // The page opens #offer-<id> only for its sample companies; a real company's offer opens here.
  function onOffer() {
    const m = location.hash.match(/^#offer-(\w+)$/);
    if (!m || !svOn()) return;
    if (svHas(m[1]) && S.offer !== m[1]) {
      S.offer = m[1];
      if (typeof all === 'function') all();
    }
    const o = cur();
    if (o && o.plain) loadReviews(o);
  }
  let svSince = 0;
  function followOffers() {
    clearTimeout(svTimer);
    const h = location.hash;
    if (!L.request || !tripIsLive() || !(h.startsWith('#offers') || h.startsWith('#offer-') || h === '#compare')) return;
    if (document.hidden) return; // starts again when the tab is seen
    if (!svSince) svSince = Date.now();
    loadOffers().finally(() => {
      // Every 2 seconds in the first minute, then every 12 seconds while companies are still answering (the window can
      // last hours before a far pickup), then every half minute.
      const gap = SV && !SV.stillComing ? 30000 : Date.now() - svSince < 60000 ? 2000 : 12000;
      svTimer = setTimeout(followOffers, gap);
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) followOffers();
  });

  /* ---------- 2. payment step: hold the offer, start the payment ---------- */
  const payBtn = () => $('#pay [data-act=paid]');
  let preparing = null;

  // The exact offer the page showed (ADR 0028), or, for the design's own list before offers load, the company's offer.
  async function offerFor(company) {
    const shown = cur();
    const id = shown && shown.id === company ? shown.offerId : null;
    for (let i = 0; i < 30; i++) {
      const r = await call('GET', `/api/v1/transfers/requests/${L.request}/offers`);
      const o = id ? r.offers.find((x) => x.id === id) : r.offers.find((x) => x.company.id.replace(/\W/g, '_') === company);
      if (o && o.status === 'active') return o;
      if (id) break; // that offer was on the page: gone or taken now
      await wait(500);
    }
    const e = new Error('This offer changed or is not there any more. Choose another one.');
    e.code = 'offer_taken';
    throw e;
  }

  async function preparePayment() {
    const o = L.nowOffer && S.offer === 'quick' ? { id: L.nowOffer, total: L.nowTotal } : await offerFor(S.offer);
    if (o.total !== cur().price) {
      const e = new Error(`The price of this offer is now ${o.total} AZN. Look at it again before you pay.`);
      e.code = 'price_changed';
      throw e;
    }
    const phone = (S.phone || '').replace(/[()-]/g, ' ').replace(/\s+/g, ' ').trim();
    const hold = await call(
      'POST',
      `/api/v1/transfers/offers/${o.id}/hold`,
      {
        ...(S.name && S.name.trim().length >= 2 ? { passengerName: S.name.trim().slice(0, 80) } : {}),
        ...(/^\+[0-9 ]{7,18}$/.test(phone) ? { passengerPhone: phone } : {}),
      },
      `hold-${L.request}-${o.id}`,
    );
    const b = hold.booking || hold;
    L.booking = b.id;
    const p = await call('POST', `/api/v1/bookings/${b.id}/payment`, {}, key());
    L.payment = p.payment.id;
    keep();
  }

  function onPay() {
    if (!L.request || !payIsLive()) {
      if (L.request === undefined && !L.notice) return;
      if (!L.notice) {
        L.notice = true;
        keep();
        toast('This kind of trip is still a sample on this site, so this booking is not real yet');
      }
      return;
    }
    const b = payBtn();
    if (b) {
      b.disabled = true;
      b.setAttribute('aria-busy', 'true');
    }
    preparing = preparePayment()
      .catch((err) => {
        L.payment = null;
        keep();
        toast(err.message);
        if (L.now) go('now');
        else if (['offer_taken', 'offer_expired', 'request_not_open', 'price_changed'].includes(err.code)) go('offers');
        else if (err.status === 401) go('request');
        else go('details');
        throw err;
      })
      .finally(() => {
        if (b) {
          b.disabled = false;
          b.removeAttribute('aria-busy');
        }
      });
    preparing.catch(() => {});
  }

  async function settle(outcome) {
    if (preparing) await preparing.catch(() => {});
    if (!L.payment) return false;
    const id = L.payment;
    L.payment = null;
    keep();
    await fetch(`/pay/sandbox/${id}`, {
      method: 'POST',
      body: new URLSearchParams({ outcome }),
      credentials: 'same-origin',
      redirect: 'manual',
    });
    return true;
  }

  /* ---------- 3. the test payment ends ---------- */
  const paid = ACT.paid;
  ACT.paid = async () => {
    if (!L.request || !payIsLive()) return paid();
    const b = payBtn();
    if (b) b.disabled = true;
    try {
      await settle('succeeded');
      const r = await call('GET', `/api/v1/bookings/${L.booking}`);
      if (r.booking.status !== 'paid') throw new Error('The payment did not go through. Try again.');
      paid();
    } catch (err) {
      toast(err.message);
      go('payment-failed');
    } finally {
      if (b) b.disabled = false;
    }
  };

  /* ---------- 4. cancel ---------- */
  const gone = ACT.gone;
  ACT.gone = async () => {
    if (!L.booking) return gone();
    try {
      await call('POST', `/api/v1/bookings/${L.booking}/cancel`, {}, `cancel-${L.booking}`);
      gone();
    } catch (err) {
      toast(err.message);
    }
  };

  /* ---------- 5. the trip page follows the real ride ---------- */
  // After booking, the live trip page (#live) shows the company's real driver (first name), car, plate and the 4-digit
  // code to tell the driver, and follows the ride's steps. On the way, it says how far the driver is (ADR 0021).
  const PIC = { sedan: 'out-corolla', suv: 'out-sorento', van: 'out-vito' };
  let trip = null;
  let tripTimer = 0;
  async function loadTrip() {
    if (!L.booking) return;
    try {
      const r = await call('GET', `/api/v1/bookings/${L.booking}`);
      trip = r.ride
        ? {
            ...r.ride,
            // On the way back of a return trip (ADR 0024) the ride goes from the first stop back to the start.
            to: r.request && (r.ride.leg === 2 ? r.request.from : r.request.to),
            at: r.ride.pickupAt || (r.request && r.request.pickupAt),
            status: r.booking.status,
          }
        : null;
    } catch {
      trip = null;
    }
    if (trip && location.hash.startsWith('#live')) showTrip();
  }
  // Where the driver is: a straight line to a known pickup place, and when the phone last said so. Roads, traffic and an
  // arrival time come with the maps account.
  function seenText(w) {
    const min = Math.max(0, Math.round((Date.now() - Date.parse(w.at)) / 60000));
    const ago = min < 1 ? 'just now' : min === 1 ? '1 minute ago' : `${min} minutes ago`;
    return w.kmAway != null ? `About ${w.kmAway < 1 ? 'less than 1' : String(w.kmAway)} km away in a straight line, seen ${ago}.` : `Seen on the way ${ago}.`;
  }
  function showTrip() {
    const t = trip;
    if (!t) return;
    clearInterval(g26);
    const d = esc(t.driver);
    const to = esc(t.to || 'your stop');
    const at = t.at ? new Date(t.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baku' }) : '';
    const title = {
      assigned: [t.leg === 2 ? `${d} will take you back` : `${d} will pick you up`, at ? `At ${at}, Baku time. Your price stays the same.` : 'Your price stays the same.'],
      on_way: [`${d} is on the way`, t.driverAt ? seenText(t.driverAt) : 'You will see here when the driver is at the door.'],
      arrived: [`${d} is here`, 'Tell the driver your code when you meet.'],
      on_board: [t.leg === 2 ? `On the way back to ${to}` : `On the way to ${to}`, 'Have a good ride.'],
      done: ['You have arrived', `Thank you for riding with ${d}.`],
    }[t.step] || ['Your ride', ''];
    put($('[data-t=livetitle]'), title[0]);
    put($('[data-t=livesub]'), title[1]);
    put($('.drv26 b'), `${d} drives you`);
    put($('.drv26 [data-t="d.car"]'), esc(t.car.model));
    put($('.drv26 .plate'), esc(t.car.plate));
    const img = $('#car26');
    if (img) img.src = `/assets/transfers/p/${PIC[t.car.type] || PIC.sedan}-s.avif`;
    $('#pin26').hidden = !t.pin;
    if (t.pin) put($('#pin26 [data-t=pin]'), esc(t.pin));
    $('#late26').hidden = true;
    $('#in26').hidden = true;
    // No driver phone is kept; messages and calls go through Ride2Room support for now.
    $('#duo26').hidden = true;
    $('#done26').hidden = t.step !== 'done';
    put($('#live [data-t="d.here"]'), t.step === 'arrived' ? `${d} is here` : 'Meet here');
  }
  if (typeof live26 === 'function') {
    const designLive = live26;
    // eslint-disable-next-line no-global-assign
    live26 = function (...a) {
      designLive.apply(this, a);
      if (trip) showTrip();
    };
  }
  function followTrip() {
    clearInterval(tripTimer);
    if (!L.booking)
      try {
        L = { ...JSON.parse(sessionStorage.getItem(KEY) || '{}'), ...L };
      } catch {
        /* nothing kept */
      }
    if (!location.hash.startsWith('#live') || !L.booking) return;
    loadTrip();
    tripTimer = setInterval(() => {
      if (!location.hash.startsWith('#live') || (trip && trip.step === 'done')) return clearInterval(tripTimer);
      loadTrip();
    }, 20000);
  }

  /* ---------- 6. the review after the ride ---------- */
  // "Rate the ride" on a real, finished ride sends the review to the server, once. Only the traveller who took the ride can
  // write it. The tip and the photos wait for real payments and photo storage, so they are not shown on a real ride.
  let rateFor = null;
  let rateText = null;
  const showRateText = () => {
    if (!rateText || location.hash !== '#rate') return;
    const who = $('#rate [data-t="d.name"]');
    if (who) put(who, rateText[0]);
    const road = $('#rate [data-t=tripshort]');
    if (road && rateText[1]) put(road, rateText[1]);
    // Reviews are public without the traveller's name (ADR 0025): say so where they write.
    const say = $('#rate label[for=r-say]');
    if (say) say.textContent = 'Tell other travellers, if you like. Everyone can read it, without your name.';
  };
  if (typeof all === 'function') {
    const designAll = all;
    // eslint-disable-next-line no-global-assign
    all = function (...a) {
      designAll.apply(this, a);
      showRateText();
    };
  }
  async function onRate() {
    rateFor = null;
    rateText = null;
    if (!L.booking) return;
    let r;
    try {
      r = await call('GET', `/api/v1/bookings/${L.booking}`);
    } catch {
      return;
    }
    if (r.booking.status !== 'completed') return;
    rateFor = L.booking;
    const tip = $('#tip28');
    if (tip) {
      tip.hidden = true;
      if (tip.previousElementSibling) tip.previousElementSibling.hidden = true;
      if (tip.nextElementSibling) tip.nextElementSibling.hidden = true;
    }
    const pic = $('.pic28');
    if (pic) pic.hidden = true;
    rateText = [esc([r.ride && r.ride.driver, r.offer && r.offer.company.name].filter(Boolean).join(', ')), r.request ? esc(r.request.trip || `${r.request.from} to ${r.request.to}`) : ''];
    showRateText();
    try {
      const mine = await call('GET', `/api/v1/bookings/${rateFor}/review`);
      if (mine.review) $('#rate').classList.add('sent');
    } catch {
      /* the form stays */
    }
  }
  const designRated = ACT.rated;
  ACT.rated = async () => {
    if (!rateFor) return designRated();
    if (!S.stars) return toast('Choose from 1 to 5 stars first');
    const tags = [...document.querySelectorAll('#tags28 input:checked')].map((i) => i.dataset.tag);
    const m = document.querySelector('[name=match]:checked');
    const text = (($('#r-say') || {}).value || '').trim().slice(0, 500);
    try {
      await call('POST', `/api/v1/bookings/${rateFor}/review`, { stars: S.stars, tags, carMatched: m ? m.value === 'yes' : null, text }, `review-${rateFor}`);
    } catch (e) {
      if (e.code !== 'already_reviewed') return toast(e.message);
    }
    $('#rate').classList.add('sent');
    $('#h-thanks').focus();
  };

  /* ---------- steps ---------- */
  let last = location.hash;
  function step() {
    const h = location.hash;
    if (h === '#pay' && last !== '#pay') onPay();
    if (h === '#payment-failed' && last === '#pay' && L.request && payIsLive()) settle('failed').catch(() => {});
    if (h.startsWith('#live') && !last.startsWith('#live')) followTrip();
    if (h === '#rate' && last !== '#rate') onRate();
    if (h.startsWith('#offer') || h === '#compare') {
      if (!svTimer || !(last.startsWith('#offer') || last === '#compare')) followOffers();
      onOffer();
    }
    last = h;
  }
  addEventListener('hashchange', step);
  if (location.hash === '#pay') onPay();
  if (location.hash.startsWith('#live')) followTrip();
  if (location.hash === '#rate') onRate();
  if (location.hash.startsWith('#offer') || location.hash === '#compare') followOffers();

  /* ---------- 7. a request sent before: from the trip planner or My trips (ADR 0031) ---------- */
  // /baku/transfers?request=<id> opens that request's offers, so the traveller chooses and pays here as usual. The server
  // answers only the traveller who sent it; anyone else is told to sign in with the email they used.
  const asked = new URLSearchParams(location.search).get('request');
  if (asked && /^[\w-]{6,64}$/.test(asked))
    (async () => {
      let r;
      try {
        r = (await call('GET', `/api/v1/transfers/requests/${encodeURIComponent(asked)}`)).request;
      } catch {
        return toast('This request is not in your account. Sign in with the email you sent it with, then open it from your trips.');
      }
      const baku = (iso) => new Date(Date.parse(iso) + 4 * 3600e3).toISOString().slice(0, 16);
      const l = r.luggage || { cabin: 0, medium: 0, large: 0, xl: 0, special: [] };
      const n = (kind) => (l.special || []).filter((x) => x.kind === kind).length;
      const other = (l.special || []).find((x) => x.kind === 'other');
      const seats = r.childSeats || {};
      Object.assign(S, {
        mode: r.kind === 'hourly' ? 'hour' : 'later',
        from: r.from,
        to: r.to || '',
        when: baku(r.pickupAt),
        car: r.car,
        lvl: r.level,
        people: r.people,
        bags: r.bags,
        lc: l.cabin || 0,
        lm: l.medium || 0,
        ll: l.large || 0,
        lx: l.xl || 0,
        ip: n('stroller'),
        iw: n('wheelchair'),
        is: n('skis_golf'),
        ib: n('bike'),
        oth: other ? other.note || '' : '',
        seat0: seats.baby || 0,
        seat1: seats.toddler || 0,
        seat2: seats.booster || 0,
        hours: r.hours || S.hours,
        out: !!r.outsideCity,
        stops: (r.stops || []).map((x) => ({ at: x.at, min: x.minutes })),
        both: !!r.returnAt,
        back: r.returnAt ? baku(r.returnAt) : '',
        same: r.sameDriverBack !== false,
        flight: r.flight || '',
        sent: 1,
        signed: true,
      });
      L = { live: true, request: r.id };
      keep();
      history.replaceState(null, '', `${location.pathname}#offers`);
      if (typeof all === 'function') all();
      if (typeof route === 'function') route();
      step();
      followOffers();
    })();

  /* ---------- 8. Ride now (ADR 0032) ---------- */
  // "Request this car" asks for real: the ride goes at the fixed price to the first company that takes it (a sample
  // company says yes in a few seconds; real companies see the bags before they take it). Then the traveller pays as for
  // any booking and the trip page follows the ride. The design booked at once; a real booking needs the payment first.
  // Signed out, the request card's email code signs in first, then the nearest driver is asked.
  let nowTimer = 0;
  function nowInput() {
    const i = requestInput();
    delete i.pickupAt;
    delete i.stops;
    delete i.returnAt;
    delete i.sameDriverBack;
    delete i.hours;
    delete i.outsideCity;
    return { ...i, kind: 'transfer', to: S.to.trim(), mode: 'now' };
  }
  async function askNow() {
    try {
      const r = await call('POST', '/api/v1/transfers/requests', nowInput(), key());
      L = { live: true, now: true, request: r.request ? r.request.id : r.id, since: Date.now() };
      keep();
      go('now-finding');
      followNow();
    } catch (err) {
      L = {};
      keep();
      toast(err.message);
      go('now');
    }
  }
  function followNow() {
    clearTimeout(nowTimer);
    if (!L.now || !L.request || L.nowOffer) return;
    nowTimer = setTimeout(async () => {
      if (!location.hash.startsWith('#now')) return;
      try {
        const r = await call('GET', `/api/v1/transfers/requests/${L.request}/offers`);
        const o = r.offers.find((x) => x.status === 'active');
        if (o) {
          L.nowOffer = o.id;
          L.nowTotal = o.total;
          keep();
          S.offer = 'quick';
          S.booked = false;
          S.cancelled = false;
          S.how = 'all';
          go('pay');
          return;
        }
        if (!r.stillComing && Date.now() > (L.since || 0) + 125e3) {
          L = {};
          keep();
          go('now-none');
          return;
        }
      } catch (err) {
        if (err.status === 401 || err.status === 404) {
          L = {};
          keep();
          return go('now');
        }
      }
      followNow();
    }, 1500);
  }
  if (typeof now16 === 'function') {
    const drawNow = now16;
    now16 = function (...a) {
      const out = drawNow(...a);
      if (L.now && L.request) {
        clearTimeout(findT); // the design's sample "yes": the real one comes from the server
        followNow();
      }
      return out;
    };
  }
  const reqnow = ACT.reqnow;
  ACT.reqnow = async () => {
    if (typeof lugstop === 'function' && lugstop()) return; // the luggage must be complete first, as in the design
    const signedIn = await fetch('/api/auth/get-session', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !!(j && j.user))
      .catch(() => false);
    if (!signedIn) {
      L = { now: true };
      keep();
      toast('Sign in with a code from your email, then we ask the nearest driver');
      return go('request');
    }
    if (!reqnow) return;
    await askNow();
  };
  const stopnow = ACT.stopnow;
  ACT.stopnow = async () => {
    clearTimeout(nowTimer);
    const id = L.now && L.request;
    L = {};
    keep();
    if (id) await call('POST', `/api/v1/transfers/requests/${id}/cancel`, {}).catch(() => {});
    stopnow();
  };
})();
