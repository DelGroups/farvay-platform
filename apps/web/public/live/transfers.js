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
 * Parts the API does not have yet (ride now, codes, pay on site) keep the design's sample behaviour, and the page says so.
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
  const tripIsLive = () => S.mode === 'later' || S.mode === 'hour';
  const payIsLive = () => tripIsLive() && COMPANIES.has(S.offer) && !S.code && S.how !== 'site';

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
        L = { live: tripIsLive() };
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

  /* ---------- 2. payment step: hold the offer, start the payment ---------- */
  const payBtn = () => $('#pay [data-act=paid]');
  let preparing = null;

  async function offerFor(company) {
    for (let i = 0; i < 30; i++) {
      const r = await call('GET', `/api/v1/transfers/requests/${L.request}/offers`);
      const o = r.offers.find((x) => x.company.id === company);
      if (o) return o;
      await wait(500);
    }
    throw new Error('This offer is not there any more. Choose another one.');
  }

  async function preparePayment() {
    const o = await offerFor(S.offer);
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
        if (['offer_taken', 'offer_expired', 'request_not_open', 'price_changed'].includes(err.code)) go('offers');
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
    last = h;
  }
  addEventListener('hashchange', step);
  if (location.hash === '#pay') onPay();
  if (location.hash.startsWith('#live')) followTrip();
  if (location.hash === '#rate') onRate();
})();
