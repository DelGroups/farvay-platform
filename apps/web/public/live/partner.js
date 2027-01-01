/*
 * Connects the approved partner panel to Ride2Room's server (ADR 0006, ADR 0009).
 *
 * The panel keeps its look and steps. This script adds the real step where the design has it:
 *   - sign in with a work email and a 6-number code   -> Better Auth email code (SMS can replace it later)
 *   - after sign-in                                   -> the company, and Ride2Room's rules from the database
 *                                                       (window.FARVAY_RULES, then the 'farvay:rules' event)
 *   - Requests, sending a price                       -> the real open requests and offers (transfer companies)
 *   - Bookings                                        -> the bookings the company won, the traveller's name once paid;
 *                                                       an automatic price that was booked asks "Say that you have seen it"
 *                                                       (the luggage), and the answer is saved
 *   - Automatic prices                                -> the company's rules are kept on the server (ADR 0012); only the
 *                                                       company's ready cars are sent
 *   - Cars, drivers                                   -> the company's real list; "Add a car" also asks type and level and
 *                                                       saves the car, which waits for its check (photos need storage)
 *   - A booking's driver and car, the driver's page   -> saved on the server; "On board" needs the traveller's 4-digit code
 *   - Team                                            -> the company's real team; an owner invites by work email and takes
 *                                                       people off (the row stays for the history)
 * Everything else (photos, money, reviews, rooms, tickets) is still the design's
 * sample and keeps nothing on the server yet. Without a partner sign-in only the sign-in and joining pages open.
 *
 * Runs after the design's script and uses its globals: S, F, v, arg, KIND, CARS, REQ, BK, DAY, route, draw, go, setb,
 * toast, bad, Gate.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof REQ === 'undefined' || typeof route !== 'function') return;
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
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));

  /* ---------- who may see what ---------- */
  const OPEN = ['signin', 'code', 'join', 'sent', 'noaccess', 'forgot', 'newpass', 'lost'];
  let me = null;
  let email = '';
  const viewOf = (h) => {
    const a = (h.replace(/^#/, '') || 'signin').split('--')[0];
    const m = a.match(/^(request|booking|job|car|camera)-/);
    return m ? m[1] : a;
  };
  const designRoute = route;
  // eslint-disable-next-line no-global-assign
  route = function (first) {
    if (!me && !OPEN.includes(viewOf(location.hash))) {
      if (location.hash !== '#signin') {
        history.replaceState(null, '', '#signin');
      }
    }
    return designRoute(first);
  };

  /* ---------- the company's real data, in the shapes the panel draws ---------- */
  const KINDS = { transfer: 'car', hotel: 'room', ticket: 'tick', tour: 'tour' };
  const LV = { economy: 1, comfort: 2, premium: 3 };
  const CAR = { sedan: 'sedan', suv: 'SUV', van: 'van' };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const bakuNow = () => new Date(Date.now() + 4 * 3600e3);
  const dayOff = (iso) => {
    const d = new Date(new Date(iso).getTime() + 4 * 3600e3).toISOString().slice(0, 10);
    const t = bakuNow().toISOString().slice(0, 10);
    return Math.round((Date.parse(d) - Date.parse(t)) / 864e5);
  };
  const hhmm = (iso) => new Date(new Date(iso).getTime() + 4 * 3600e3).toISOString().slice(11, 16);
  const minsLeft = (iso) => Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60000));
  const needs = (r) => {
    const n = [];
    const c = r.childSeats || {};
    if (c.baby) n.push(`Baby seat${c.baby > 1 ? ' x' + c.baby : ''}`);
    if (c.toddler) n.push(`Child seat${c.toddler > 1 ? ' x' + c.toddler : ''}`);
    if (c.booster) n.push(`Booster seat${c.booster > 1 ? ' x' + c.booster : ''}`);
    for (const x of r.needs || []) n.push(cap(String(x).replace(/-/g, ' ')));
    if (r.note) n.push(r.note);
    return n;
  };
  // Luggage by size, in the panel's own keys (lx extra large, ll large, lm medium, lc cabin, ip pram, iw wheelchair, is ski or golf, ib bike).
  function lugOf(l) {
    if (!l) return {};
    const n = (kind) => l.special.filter((i) => i.kind === kind).length;
    return { lx: l.xl, ll: l.large, lm: l.medium, lc: l.cabin, ip: n('stroller'), iw: n('wheelchair'), is: n('skis_golf'), ib: n('bike') };
  }
  const otherBig = (l) => (l ? l.special.filter((i) => i.kind === 'other').map((i) => `Big item: ${i.note || 'see the note'}`) : []);
  // The trip's shape, so the company prices all of it (ADR 0024): stops and waits, the way back, the hours.
  function shapeOf(r) {
    const out = [];
    if (r.kind === 'hourly') out.push(`${r.hours} hours, ${20 * r.hours} km included${r.outsideCity ? ', also outside the city' : ', in the city'}`);
    (r.stops || []).forEach((x, i) => out.push(`Stop ${i + 1}: ${x.at}, ${x.minutes} min`));
    if (r.returnAt) out.push(`Back on ${dayOff(r.returnAt)} at ${hhmm(r.returnAt)}${r.sameDriverBack ? ', same driver' : ''}`);
    return out;
  }
  // The design writes these rows into HTML as they are; traveller text (places, stops, notes, names) is escaped here.
  // Every string at any depth, so a nested field added later is covered too.
  const safe = (v) => {
    if (typeof v === 'string') return esc(v);
    if (Array.isArray(v)) return v.map(safe);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, safe(x)]));
    return v;
  };
  function asRequest(r) {
    const left = minsLeft(r.offersCloseAt);
    return {
      id: r.id,
      t: r.trip || `${r.from} to ${r.to}`,
      d: dayOff(r.pickupAt),
      h: hhmm(r.pickupAt),
      f: r.from,
      to: r.to,
      km: r.km || 0,
      min: r.minutes ? (r.minutes >= 60 ? `${Math.floor(r.minutes / 60)} h ${r.minutes % 60} min` : `${r.minutes} min`) : '',
      pp: r.people,
      bg: r.bags ? `${r.bags} ${r.bags === 1 ? 'bag' : 'bags'}` : 'None',
      lg: lugOf(r.luggage),
      cls: `${cap(r.level)} ${CAR[r.car] || r.car}`,
      k: r.car,
      lv: LV[r.level] || 1,
      need: shapeOf(r).concat(needs(r), otherBig(r.luggage)),
      fl: r.flight ? `Flight ${r.flight}` : '',
      left,
      of: left > 1440 ? 'offerFar' : left > 90 ? 'offerLong' : left > 30 ? 'offerMid' : 'offerShort',
      last: r.fixedPrice || 0,
      sug: r.fixedPrice || 0,
      z: r.areas || undefined,
      end: Date.parse(r.offersCloseAt),
    };
  }
  function asBooking(b) {
    const r = b.ride;
    // The way back of a return trip (ADR 0024): pickup at the first road's end, at the return time.
    const back = !!(b.driveBy && b.driveBy.leg === 2 && r.returnAt);
    const at = back ? r.returnAt : r.pickupAt;
    return {
      id: b.id,
      t: back ? `Way back: ${r.to} to ${r.from}` : r.trip || `${r.from} to ${r.to}`,
      d: dayOff(at),
      h: hhmm(at),
      f: back ? r.to : r.from,
      to: back ? r.from : r.to,
      who: b.passenger && b.passenger.name ? b.passenger.name : 'Traveller',
      tel: b.passenger && b.passenger.phone ? b.passenger.phone : '',
      pp: r.people,
      bg: r.bags ? `${r.bags} ${r.bags === 1 ? 'bag' : 'bags'}` : 'None',
      lg: lugOf(r.luggage),
      cls: `${cap(r.level)} ${CAR[r.car] || r.car}`,
      k: r.car === 'suv' ? 'sedan' : r.car,
      lv: LV[r.level] || 1,
      az: b.total,
      no: b.ref,
      st: b.luggageToConfirm ? 0 : b.status === 'completed' ? 6 : b.driveBy && b.driveBy.step ? 2 + RIDE.indexOf(b.driveBy.step) : 1,
      drv: b.driveBy && b.driveBy.driverId ? shortId(b.driveBy.driverId, 'demo-driver-') : undefined,
      car: b.driveBy && b.driveBy.carId ? shortId(b.driveBy.carId, 'demo-car-') : undefined,
      left: Math.max(1, Math.round((new Date(at).getTime() - Date.now()) / 6e4)),
      fl: r.flight && !back ? `Flight ${r.flight}` : '',
      ad: back ? r.to : r.from,
      need: shapeOf(r).concat(needs(r), otherBig(r.luggage)),
      dur: r.kind === 'hourly' ? (r.hours || 1) * 60 : r.minutes || 45,
      // What happened, from the server's events (oldest first; the page shows the newest on top).
      hist: (b.history || []).map((h) => [h.by === 'traveller' && !/traveller/i.test(h.text) ? `${h.text}, by the traveller` : h.text, whenText(h.at)]),
    };
  }
  function whenText(iso) {
    const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
    const n = dayOff(iso);
    const day = n === 0 ? 'Today' : n === -1 ? 'Yesterday' : `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`;
    return `${day}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  }
  const fill = (list, items) => list.splice(0, list.length, ...items);

  // The bell's "Earlier today": what happened to the company's bookings since midnight in Baku, newest first, from
  // the same events as each booking's history (no codes, no phone numbers).
  const EARLIER_OF = /^(Paid by the traveller|Cancelled|Ride done|Bags said not to fit|The traveller chose this offer)/;
  let EARLIER = [];
  function earlierFrom(bookings) {
    const out = [];
    for (const b of bookings)
      for (const h of b.history || [])
        if (dayOff(h.at) === 0 && EARLIER_OF.test(h.text))
          out.push([Date.parse(h.at), h.text, `${b.ride.from} → ${b.ride.to}, ${hhmm(h.at)}`, b.status === 'cancelled' ? '' : `booking-${b.id}`]);
    EARLIER = out.sort((x, y) => y[0] - x[0]).slice(0, 8).map((x) => x.slice(1));
  }

  // Demo activity (ADR 0039): the sample company's made-up rides, money and reviews are labelled as such.
  function demoNote() {
    if (!me.demo || document.getElementById('demo-note')) return;
    const n = document.createElement('p');
    n.id = 'demo-note';
    n.setAttribute('role', 'note');
    n.textContent = 'Demo data: made-up rides and travellers. Real companies never see them.';
    n.style.cssText =
      'position:fixed;right:12px;bottom:12px;z-index:60;max-width:min(80vw,340px);margin:0;padding:6px 12px;border-radius:999px;background:#0B1B3F;color:#fff;font:500 12px/16px var(--font-sans,system-ui);opacity:.92;box-shadow:0 6px 24px rgba(11,27,63,.25);text-align:center;pointer-events:none';
    document.body.appendChild(n);
  }

  async function load() {
    demoNote();
    const kind = KINDS[me.company.service] || 'car';
    S.kind = kind;
    KIND[kind].n = me.company.name;
    await loadTeam();
    await loadPrefs(kind).catch(() => {});
    if (kind === 'car') {
      const [rq, of, bk] = await Promise.all([
        call('GET', '/api/v1/partner/requests'),
        call('GET', '/api/v1/partner/offers'),
        call('GET', '/api/v1/partner/bookings'),
      ]);
      fill(REQ.car, rq.requests.filter((r) => !r.myOffer || r.myOffer.status === 'active').map((r) => safe(asRequest(r))));
      fromRules(rq.requests);
      S.sent = {};
      for (const o of of.offers)
        if (o.status === 'active') S.sent[o.requestId] = { az: o.total, car: (CARS.find((c) => o.carModel.startsWith(c.t.split(',')[0])) || {}).id, at: '', oid: o.id };
      OFFERS = of.offers;
      await Promise.all([loadAuto(), loadFleet(), loadReviews(), loadMoney(), loadWay(), loadChats()]);
      await loadRules(); // after the cars, so each rule's cars are known
      photosForHash(); // a car's photos, when the panel opened on a car
      const won = bk.bookings.filter((b) => b.status !== 'cancelled').map((b) => safe(asBooking(b)));
      earlierFrom(bk.bookings);
      fill(BK.car, won);
      fill(
        DAY.car,
        won.filter((b) => b.d === 0).map((b) => [b.h, 45, b.t, '', b.who, b.id]),
      );
      live();
      watchMap(); // the panel may open on the live map
    }
    if (kind === 'room') await loadHotel();
    if (kind === 'tick') await loadTickets();
    if (kind === 'tour') await loadTour();
    // Hotel, ticket and tour companies: their lists are already real, and an empty PANEL_LIVE tells the approved page to
    // drop what is still sample there (the clock fixed at 14:20, the chat badge, the week's sum).
    if (kind !== 'car') window.PANEL_LIVE = { chats: [] };
    draw();
  }

  /* ---------- a tour company: private requests, its one price for each, and the tours it won (ADR 0030) ---------- */
  const TOUR_BAGS = { cabin: 'lc', medium: 'lm', large: 'll', xl: 'lx', stroller: 'ip', sport: 'is' };
  const minsOf = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
  const tourBags = (b) => {
    const lg = {};
    for (const [k, n] of Object.entries(b || {})) if (TOUR_BAGS[k] && n > 0) lg[TOUR_BAGS[k]] = n;
    return lg;
  };
  // Minutes earlier or later than the tour's usual start (the design's "at").
  const tourShift = (x) => {
    const t = typeof TOUR === 'object' && TOUR[x.tour.id];
    return t ? minsOf(x.start) - minsOf(t.days[0][0].h) : 0;
  };
  const tourBase = (x) => ({
    tour: x.tour.id,
    d: dateOff(x.day),
    at: tourShift(x),
    pp: x.adults,
    ch: x.children,
    car: x.car === 'van' ? 'van' : 'suv',
    lang: x.lang,
    lg: tourBags(x.bags),
    say: x.note || '',
  });
  const incOf = (i) => (i ? { tk: i.tickets ? 1 : 0, ln: i.lunch ? 1 : 0, yr: i.carYear, lg: i.langs || [], nt: i.note || '' } : { tk: 0, ln: 0, yr: 2023, lg: [], nt: '' });
  let tourIds = new Set();
  async function loadTour() {
    const [rq, bk] = await Promise.all([call('GET', '/api/v1/partner/tour/requests'), call('GET', '/api/v1/partner/tour/bookings')]);
    const known = rq.requests.filter((x) => typeof TOUR === 'object' && TOUR[x.tour.id]);
    tourIds = new Set(known.map((x) => x.id));
    fill(
      REQ.tour,
      known.map((x) => safe({ id: x.id, ...tourBase(x), who: x.firstName, left: minsLeft(x.offersUntil), of: 'tourAnswer' })),
    );
    // S.sent tells the design which requests already have this company's price; a new entry made by the design's
    // "Send" is sent to the server here, and taken back if the server refuses it.
    const sent = {};
    for (const x of known)
      if (x.yourOffer) sent[x.id] = { az: x.yourOffer.price, ...incOf(x.yourOffer.includes), at: '', until: x.yourOffer.validUntil ? hhmm(x.yourOffer.validUntil) : '', oid: x.yourOffer.id };
    S.sent = new Proxy(sent, {
      set(t, k, v) {
        t[k] = v;
        if (S.kind === 'tour' && tourIds.has(k) && v && !v.oid) sendTour(k, v);
        return true;
      },
    });
    fill(
      BK.tour,
      bk.bookings
        .filter((x) => typeof TOUR === 'object' && TOUR[x.tour.id])
        .map((x) =>
          safe({
            id: x.id,
            ...tourBase(x),
            who: x.name,
            ad: x.pickUp || '',
            az: x.total || 0,
            no: x.ref,
            st: x.status === 'cancelled' ? 2 : x.past ? 1 : 0,
            inc: incOf(x.includes),
          }),
        ),
    );
    if (typeof DAY === 'object') fill((DAY.tour = DAY.tour || []), []);
    if (typeof REV === 'object') REV.tour = [];
  }
  const sendingTour = new Set();
  function sendTour(id, v) {
    if (sendingTour.has(id)) return; // one price at a time for a request
    const back = (t) => {
      delete S.sent[id];
      toast(t);
      draw(1);
    };
    if (!Number(v.yr)) return back('Give the car’s year');
    if (!v.lg || !v.lg.length) return back('Choose the guide’s languages');
    sendingTour.add(id);
    const body = { price: Number(v.az), includes: { tickets: !!v.tk, lunch: !!v.ln, carYear: Number(v.yr), langs: v.lg } };
    if (v.nt) body.includes.note = String(v.nt).slice(0, 200);
    call('POST', `/api/v1/partner/tour/requests/${encodeURIComponent(id)}/offers`, body, key()).then(
      (res) => {
        const o = res && res.offer;
        sendingTour.delete(id);
        if (o && S.sent[id]) Object.assign(S.sent[id], { oid: o.id, until: o.validUntil ? hhmm(o.validUntil) : S.sent[id].until });
      },
      (err) => {
        sendingTour.delete(id);
        delete S.sent[id];
        toast(err.message);
        loadTour().then(draw, () => {});
      },
    );
  }

  /* ---------- a ticket seller: who comes at each time, and the code at the door ---------- */
  let TIX = null;
  async function loadTickets() {
    TIX = await call('GET', '/api/v1/partner/tickets/departures');
    const name = esc(TIX.place.name);
    const sold = TIX.departures.filter((x) => x.people > 0);
    fill(
      BK.tick,
      sold.map((x) => ({
        id: `${x.day}_${(x.time || 'day').replace(':', '')}`,
        t: `${name}${x.time ? ', ' + x.time : ''}`,
        d: dateOff(x.day),
        who: `${plural(x.people, 'guest')}, ${plural(x.orders, 'order')}`,
        az: x.total,
        no: x.time || '',
        st: 1,
        dep: x,
      })),
    );
    fill(
      DAY.tick,
      TIX.departures
        .filter((x) => dateOff(x.day) === 0)
        .map((x) => [x.time || '10:00', 60, `${x.time ? 'Cruise' : name}, ${plural(x.people, 'guest')}`, x.seatsLeft === null ? '' : x.seatsLeft ? `${plural(x.seatsLeft, 'seat')} left` : 'Full', '', x.people ? `${x.day}_${(x.time || 'day').replace(':', '')}` : '']),
    );
  }
  const ticketsLive = () => me && S.kind === 'tick' && TIX;
  // One departure: the counts the server gives (the seller sees names only at the door, one ticket at a time).
  const designBooking = V.booking;
  V.booking = function (...a) {
    if (!ticketsLive()) return designBooking.apply(this, a);
    const b = BK.tick.find((x) => x.id === arg);
    if (!b) return V.lost();
    const x = b.dep;
    const rows = [
      ['Guests', String(x.people)],
      ['Orders', String(x.orders)],
      ['Already in', String(x.checkedIn)],
      ...(x.seats === null ? [] : [['Seats left', String(x.seatsLeft)]]),
      ['Sold', `${x.total} AZN`],
    ];
    return (
      bkl('Visitors', 'bookings') +
      h1(b.t, `${dt(b.d)}. ${b.who}`) +
      `<div class="act">${lk('Check a code', 'scan', 'primary')}</div><dl class="dl" style="margin-top:24px">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
    );
  };
  // The code under a ticket is six letters and numbers, not the design's four-number sample.
  new MutationObserver(() => {
    const i = document.getElementById('i-scan');
    if (!i || !ticketsLive() || i.dataset.real) return;
    i.dataset.real = '1';
    i.maxLength = 8;
    i.inputMode = 'text';
    i.autocapitalize = 'characters';
    const hint = i.form && i.form.querySelector('.sm.mu');
    if (hint) hint.textContent = 'Type the six letters and numbers under the code.';
  }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
  const doorBox = (good, title, line) =>
    `<div class="pn" style="margin-top:20px;background:var(--${good ? 'success' : 'danger'}-soft)"><h2 class="t2" style="margin:0">${title}</h2><p>${line}</p></div>`;
  function doorText(r) {
    const n = dateOff(r.day);
    const when = `${r.time ? 'at ' + r.time + ' ' : ''}${n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'on ' + dt(n)}`;
    const what = (r.tickets || []).map((t) => `${t.count} ${esc(t.type).toLowerCase()}${t.count > 1 ? 's' : ''}`).join(', ');
    if (r.result === 'ok') return doorBox(true, 'Let them in', `${what}, ${when}. ${esc(r.firstName)}.`);
    if (r.result === 'used') return doorBox(false, 'Used before', `Someone came in with it at ${hhmm(r.usedAt)}${dateOff(r.usedAt.slice(0, 10)) === 0 ? ' today' : ''}.`);
    if (r.result === 'other_day') return doorBox(false, 'Not for today', `This ticket is for ${what}, ${when}.`);
    return doorBox(false, 'We don’t know this number', 'Check it and type it again.');
  }
  /* ---------- a hotel: bookings to answer and "better price" questions ---------- */
  const dateOff = (ymd) => Math.round((Date.parse(ymd) - Date.parse(bakuNow().toISOString().slice(0, 10))) / 864e5);
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  async function loadHotel() {
    const [bk, qs] = await Promise.all([call('GET', '/api/v1/partner/hotel/bookings'), call('GET', '/api/v1/partner/hotel/price-questions')]);
    S.sent = {};
    fill(
      REQ.room,
      qs.questions.map((q) => {
        const left = minsLeft(q.answerBy);
        return {
          id: q.id,
          t: `${plural(q.nights, 'night')}, ${q.rooms > 1 ? plural(q.rooms, 'room') : esc(q.room.name).toLowerCase()}`,
          d: dateOff(q.checkIn),
          h: '',
          pp: q.adults + q.children,
          left,
          of: left > 1440 ? 'offerFar' : left > 90 ? 'offerLong' : left > 30 ? 'offerMid' : 'offerShort',
          last: q.shown,
          sug: q.shown,
          ask: q.shown,
          cls: `${esc(q.room.name)}${q.breakfast ? ' with breakfast' : ''}`,
          need: [...(q.children ? [plural(q.children, 'child') + ' in the room'] : []), ...(q.wishes || []).map(esc)],
          nights: q.nights,
        };
      }),
    );
    const live = bk.bookings.filter((b) => b.status === 'waiting_hotel' || b.status === 'confirmed');
    fill(
      BK.room,
      live.map((b) => ({
        id: b.id,
        t: `${esc(b.guestName)}, ${plural(b.nights, 'night')}`,
        d: dateOff(b.checkIn),
        who: esc(b.guestName),
        pp: b.adults + b.children,
        cls: `${b.rooms > 1 ? b.rooms + ' x ' : ''}${esc(b.room.name)}${b.breakfast ? ' with breakfast' : ''}`,
        az: b.total,
        no: b.ref,
        st: b.status === 'waiting_hotel' ? 0 : 1,
        need: b.children ? [plural(b.children, 'child') + ' in the room'] : [],
        nights: b.nights,
        left: b.answerBy ? Math.max(1, minsLeft(b.answerBy)) : 0,
        pay: b.payAtHotel
          ? 'Pays you at the desk. The card was checked'
          : b.status === 'waiting_hotel'
            ? 'Held on the guest’s card. Taken when you confirm'
            : 'Paid to Ride2Room',
      })),
    );
    fill(
      DAY.room,
      live.filter((b) => b.status === 'confirmed' && dateOff(b.checkIn) === 0).map((b) => ['14:00', 60, `${esc(b.guestName)} arrives`, `${esc(b.room.name)}, ${plural(b.nights, 'night')}`, '', b.id]),
    );
  }
  const hotelLive = () => me && S.kind === 'room';
  addEventListener(
    'click',
    (e) => {
      if (!hotelLive()) return;
      const ok = e.target.closest && e.target.closest('[data-ok]');
      const cant = e.target.closest && e.target.closest('[data-a="cant"]');
      if (!ok && !cant) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = ok ? ok.dataset.ok : arg;
      const b = BK.room.find((x) => x.id === id);
      const answer = (yes) =>
        call('POST', `/api/v1/partner/hotel/bookings/${id}/answer`, { answer: yes ? 'yes' : 'no' }, key()).then(
          async () => {
            await loadHotel();
            go('bookings');
            toast(yes ? 'Confirmed. The guest knows' : 'Said no. The guest gets other hotels and the money back');
          },
          (err) => toast(err.message),
        );
      if (ok) return answer(true);
      if (!b || b.st !== 0) return toast('For a confirmed guest, write to Ride2Room support from Help, and we find the guest another room.');
      ask('No room for this guest?', '<p>The guest gets other hotels at once, and the held money goes back to their card.</p>', 'Say no', () => void answer(false), 1, 'Keep it');
    },
    true,
  );
  // The sample company keeps the design's ids (corolla, elvin...), so its photos and texts show; real ids stay as they are.
  const shortId = (id, prefix) => (id.startsWith(prefix) ? id.slice(prefix.length) : id);
  const REAL = {};
  const TYPE = { sedan: 'sedan', suv: 'SUV', van: 'van' };
  const PIC = { sedan: 'out-camry', suv: 'out-sorento', van: 'out-vito' };
  const title = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  async function loadFleet() {
    const f = await call('GET', '/api/v1/partner/cars');
    fill(
      CARS,
      f.cars.map((c) => ({
        // The sample company keeps the design's ids, so its photos show; every text is the server's, escaped.
        id: (REAL[shortId(c.id, 'demo-car-')] = c.id, shortId(c.id, 'demo-car-')),
        t: esc(c.model),
        l: `${title(c.level)} ${TYPE[c.car]}`,
        k: c.car,
        lv: LV[c.level],
        y: c.year,
        p: c.seats,
        pl: esc(c.plate),
        im: PIC[c.car],
        ok: c.status === 'ready' ? 1 : 0,
        realId: c.id,
      })),
    );
    fill(
      DRV,
      f.drivers.map((d) => [(REAL[shortId(d.id, 'demo-driver-')] = d.id, shortId(d.id, 'demo-driver-')), esc(d.name), esc(d.about)]),
    );
  }
  // A ready car the design has no sample photos for still opens, with its details.
  const designCar = V.car;
  V.car = function (...a) {
    try {
      return designCar.apply(this, a);
    } catch {
      const c = CARS.find((x) => x.id === arg);
      return c ? h1(c.t, `${c.l}, ${c.y}. ${c.pl}`) + '<p class="sub">Ready: this car gets requests.</p>' : V.lost();
    }
  };
  /* ---------- the car's ten photos for its check (ADR 0019) ---------- */
  const PH = {};
  const realCar = (id) => CARS.find((x) => x.id === id && x.realId);
  async function loadPhotos(id, redraw = true) {
    const c = realCar(id);
    if (!c) return;
    try {
      const r = await call('GET', `/api/v1/partner/cars/${encodeURIComponent(c.realId)}/photos`);
      PH[id] = r;
      // The camera starts at the first shot with no photo, or one the team asked to take again.
      const first = r.shots.findIndex((x) => !x.photo || x.photo.state === 'take_again');
      if (!c.ok) S.cars[id] = first < 0 ? 10 : first;
      if (redraw) draw();
    } catch {
      /* the design's view stays */
    }
  }
  const STATE = { checked: 'Checked', waiting: 'Sent. We check it soon', take_again: 'Take it again' };
  const ownPhotos = (c) => PH[c.id] && (!c.ok || PH[c.id].shots.some((x) => x.photo));
  const carWithPhotos = V.car;
  V.car = function (...a) {
    const c = realCar(arg);
    if (!c || !ownPhotos(c)) return carWithPhotos.apply(this, a);
    const shots = PH[c.id].shots,
      have = shots.filter((x) => x.photo && x.photo.state !== 'take_again').length,
      again = shots.filter((x) => x.photo && x.photo.state === 'take_again').length;
    return (
      bkl('Cars', 'stock') +
      `<div class="hd"><div>${h1(c.t, `${c.l}, ${c.y}. ${c.pl}`)}</div>${c.ok ? '<span class="fv-badge fv-badge--success">Ready</span>' : ''}</div>` +
      `<p class="sub">${c.ok ? 'Ready: this car gets requests. New photos go to our check too.' : again ? `We asked for ${again === 1 ? 'one photo' : again + ' photos'} again. The note is under it.` : `${have} of 10 photos are there. The car gets no requests until we have checked them. The child seat photo is only if you have one.`}</p>` +
      `<div class="act">${lk(c.ok ? 'Take new photos' : 'Go on with the photos', 'camera-' + c.id, c.ok ? 'outline' : 'primary')}</div>` +
      `<ul class="shots">${shots
        .map((x) => {
          const ph = x.photo;
          const pic = ph ? `<img src="${esc(ph.url)}" width="400" height="300" alt="" loading="lazy" style="object-fit:cover">` : `<div class="em">${I('plus')}</div>`;
          const small = ph ? (ph.state === 'take_again' ? `Take it again: ${esc(ph.note || '')}` : x.shot === 9 ? `${STATE[ph.state]}. Only we see it` : STATE[ph.state]) : x.optional ? 'Only if you have one' : 'Missing';
          return `<li>${pic}<p>${esc(x.name)}<small>${small}</small></p></li>`;
        })
        .join('')}</ul>`
    );
  };
  // Phone photos are 3 to 8 MB: made smaller on the phone first (at most 2000 px, JPEG), which also turns HEIC into JPEG.
  async function smaller(f) {
    try {
      const bm = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const k = Math.min(1, 2000 / Math.max(bm.width, bm.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bm.width * k);
      cv.height = Math.round(bm.height * k);
      cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
      bm.close();
      const out = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
      return out || f;
    } catch {
      return f; // not a picture this browser can read: the server says why
    }
  }
  if (typeof A !== 'undefined') {
    const designShoot = A.shoot;
    A.shoot = function (...a) {
      const c = realCar(arg);
      if (!c || !PH[c.id]) return designShoot.apply(this, a);
      const i = Math.min(F.sh ?? (S.cars[c.id] || 0), 9);
      const old = document.getElementById('photo-in');
      if (old) old.remove();
      const inp = document.createElement('input');
      Object.assign(inp, { type: 'file', accept: 'image/*', id: 'photo-in', className: 'vh', tabIndex: -1 });
      inp.setAttribute('capture', 'environment');
      inp.setAttribute('aria-hidden', 'true');
      document.body.append(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if (!f) return;
        const fd = new FormData();
        fd.append('shot', String(i));
        fd.append('photo', await smaller(f), 'photo.jpg');
        toast('Sending the photo');
        try {
          const r = await fetch(`/api/v1/partner/cars/${encodeURIComponent(c.realId)}/photos`, { method: 'POST', body: fd, credentials: 'same-origin', headers: { Accept: 'application/json' } });
          const j = await r.json().catch(() => null);
          if (!r.ok) throw new Error((j && j.error && j.error.message) || 'The photo did not send. Try again.');
          F.bad = '';
          await loadPhotos(c.id, false);
          const next = PH[c.id].shots.findIndex((x) => x.shot > i && (!x.photo || x.photo.state === 'take_again'));
          F.sh = next < 0 ? 10 : next;
          draw();
          toast('Sent. We check it soon');
        } catch (err) {
          F.bad = err.message;
          draw();
        }
      });
      inp.click();
    };
  }
  function photosForHash() {
    const m = location.hash.match(/^#(car|camera)-([\w-]+)$/);
    if (me && m && realCar(m[2])) void loadPhotos(m[2]);
  }
  addEventListener('hashchange', photosForHash);

  // "Add a car": the design's form, with the car's type and level, which the server needs.
  if (typeof A !== 'undefined')
    A.addcar = () =>
      ask(
        'Add a car',
        `<form class="fm" style="margin-top:16px">${fld('n-car', 'Make, model, colour', '', 'placeholder=" " maxlength="60"')}${fld('n-pl', 'Plate', '', 'placeholder=" " maxlength="15"')}${sel('n-y', 'Year', Array.from({ length: 10 }, (_, i) => String(2027 - i)), '2024')}${sel('n-k', 'Type', ['Sedan', 'SUV', 'Van'], 'Sedan')}${sel('n-lv', 'Level', ['Economy', 'Comfort', 'Premium'], 'Comfort')}</form><p class="sm mu">${K('carYears')}</p>`,
        'Add the car',
        () => {
          const model = document.getElementById('n-car').value.trim();
          const plate = document.getElementById('n-pl').value.trim();
          const miss = [!model || model.length < 3 ? 'n-car' : '', !plate || plate.length < 3 ? 'n-pl' : ''].filter(Boolean);
          for (const id of ['n-car', 'n-pl']) document.getElementById(id).setAttribute('aria-invalid', String(miss.includes(id)));
          if (miss.length) return false;
          const body = {
            model,
            plate,
            year: +document.getElementById('n-y').value,
            car: document.getElementById('n-k').value.toLowerCase(),
            level: document.getElementById('n-lv').value.toLowerCase(),
          };
          call('POST', '/api/v1/partner/cars', body, key()).then(
            async (r) => {
              await loadFleet();
              toast('Added. The car gets requests once its photos and papers are checked');
              go('car-' + r.car.id);
            },
            (err) => toast(err.message),
          );
        },
      );

  /* ---------- ride day: a driver and car for the booking, then the driver's page ---------- */
  const RIDE = ['assigned', 'on_way', 'arrived', 'on_board', 'done'];
  const isReal = (id) => S.kind === 'car' && BK.car.some((b) => b.id === id);
  const rideCall = (id, path, body) => call('POST', `/api/v1/partner/bookings/${id}/${path}`, body, key());
  addEventListener(
    'submit',
    (e) => {
      const f = e.target;
      if (!me || !f || (f.id !== 'f-drv' && f.id !== 'f-pin')) return;
      const id = f.id === 'f-drv' ? arg : arg || '';
      if (!isReal(id)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (f.id === 'f-drv') {
        const drv = (f.querySelector('[name=drv]:checked') || {}).value;
        const car = (f.querySelector('[name=vc]:checked') || {}).value;
        if (!drv || !car) return toast('Choose a driver and a ready car of the type asked for');
        rideCall(id, 'ride', { driverId: REAL[drv] || drv, carId: REAL[car] || car }).then(
          () => {
            setb(id, { st: 2, drv, car });
            F = {};
            draw(1);
            toast('The driver has the ride on their page');
          },
          (err) => toast(err.message),
        );
        return;
      }
      const pin = document.getElementById('i-pin');
      rideCall(id, 'ride/step', { step: 'on_board', pin: pin.value.trim() }).then(
        () => moved(id, 3),
        (err) => bad('#i-pin', '#e-pin', err.message),
      );
    },
    true,
  );
  function moved(id, j) {
    setb(id, { st: 2 + j });
    S.job = j;
    draw();
    scrollTo(0, 0);
  }
  addEventListener(
    'click',
    (e) => {
      const b = e.target.closest && e.target.closest('[data-j]');
      if (!b || !me || v !== 'job' || !isReal(arg)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const j = +b.dataset.j;
      if (!j) return; // "start again" is only for the sample
      rideCall(arg, 'ride/step', { step: RIDE[j] }).then(
        () => moved(arg, j),
        (err) => toast(err.message),
      );
    },
    true,
  );
  // The driver's page of a real booking opens at the ride's own step, without the design's sample code hint.
  const designJob = V.job;
  V.job = function (...a) {
    if (isReal(arg)) {
      const b = BK.car.find((x) => x.id === arg);
      const st = (S.bk[arg] && S.bk[arg].st) ?? b.st;
      if (st < 2) return h1(b.t) + '<p class="sub">Give the ride to a driver and car on the booking first.</p>';
      S.job = Math.min(4, st - 2);
    }
    const html = designJob.apply(this, a);
    setTimeout(shareWhere);
    if (!isReal(arg)) return html;
    const note = S.job === 1 || S.job === 2 ? `<p class="sm mu" id="where-note">${where.denied ? 'Your phone does not share its position, so the traveller only sees the steps. You can allow it in the browser settings.' : 'Until pickup, the traveller sees how far away you are. It stops when they are on board.'}</p>` : '';
    return html.replace('In this design it is 4817.', '') + note;
  };
  // The driver's position, only between "on the way" and pickup (ADR 0021): the newest reading goes to the server.
  const where = { watch: null, for: null, denied: false };
  function shareWhere() {
    const on = me && v === 'job' && isReal(arg) && (S.job === 1 || S.job === 2) && 'geolocation' in navigator;
    if (!on || where.for !== arg) {
      if (where.watch !== null) navigator.geolocation.clearWatch(where.watch);
      where.watch = null;
      where.for = null;
    }
    if (!on || where.watch !== null) return;
    const id = arg;
    where.for = id;
    where.watch = navigator.geolocation.watchPosition(
      (pos) => {
        call('POST', `/api/v1/partner/bookings/${encodeURIComponent(id)}/ride/position`, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.min(100000, pos.coords.accuracy || 0),
        }).catch(() => {});
      },
      (err) => {
        if (err.code === 1 && !where.denied) {
          where.denied = true;
          draw();
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 },
    );
  }
  addEventListener('hashchange', () => setTimeout(shareWhere));

  /* ---------- the team ---------- */
  const ROLE = { owner: ['Owner', 'Sees everything, money too'], staff: ['Dispatcher', 'Answers requests, chooses drivers'], driver: ['Driver', 'Sees only the rides given to them'] };
  const ROLE_OF = { Owner: 'owner', Dispatcher: 'staff', Driver: 'driver' };
  async function loadTeam() {
    if (me.role === 'driver') return fill(S.team, []);
    const { team } = await call('GET', '/api/v1/partner/team');
    fill(
      S.team,
      team.map((m) => [esc(m.name) + (m.you ? ' (you)' : ''), ...ROLE[m.role], m.id]),
    );
  }
  if (typeof A !== 'undefined') {
    const designInvite = A.invite;
    A.invite = () => {
      designInvite();
      if (!me) return;
      box = () => {
        const name = document.getElementById('n-name').value.trim();
        const email = document.getElementById('n-who').value.trim();
        if (name.length < 2) return bad('#n-name', '#e-nw', 'Type their name.'), false;
        if (!SIGN.ok(email)) return bad('#n-who', '#e-nw', SIGN.e), false;
        const role = ROLE_OF[document.querySelector('[name=role]:checked').value.split('|')[0]];
        call('POST', '/api/v1/partner/team', { name, email, role }, key()).then(
          async () => {
            await loadTeam();
            draw();
            toast('Added. They sign in at this page with a code sent to that email');
          },
          (err) => toast(err.message),
        );
      };
    };
  }
  addEventListener(
    'click',
    (e) => {
      const b = e.target.closest && e.target.closest('[data-out]');
      if (!b || !me || v !== 'team') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const row = S.team[+b.dataset.out];
      if (!row || !row[3]) return;
      call('DELETE', `/api/v1/partner/team/${row[3]}`, undefined, key()).then(
        async () => {
          await loadTeam();
          draw();
          toast('Taken off the team. They can no longer sign in here');
        },
        (err) => toast(err.message),
      );
    },
    true,
  );

  /* ---------- money ---------- */
  // The company's real money: rides booked and not driven yet, rides done and waiting for payday, and payouts (none until
  // real card payments are on). Owners only; the server refuses everyone else.
  let MONEY = null;
  let REFER = null;
  async function loadMoney() {
    MONEY = me.role === 'owner' ? await call('GET', '/api/v1/partner/money') : null;
    // The invite link and the companies it brought in (ADR 0046); owners only, so others keep the empty state.
    REFER = me.role === 'owner' ? await call('GET', '/api/v1/partner/refer').catch(() => null) : null;
  }
  const az = (x) => Number(x || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const designMoney = V.money;
  V.money = function (...a) {
    if (S.kind !== 'car') return designMoney.apply(this, a);
    if (me.role !== 'owner') return h1('Money') + '<p class="sub">Only an owner of the company sees the money page.</p>';
    return designMoney.apply(this, a); // the approved screen, filled through PANEL_LIVE (weeks, payments)
  };
  // eslint-disable-next-line no-unused-vars
  const oldMoney = function () {
    if (!MONEY) return '';
    const m = MONEY;
    const own = m.sharePercent != null;
    const v = (x) => (own ? x.yours : x.total);
    const wk = m.weeks.map((w) => v(w) || 0);
    const mx = Math.max(1, ...wk);
    const day = (t, o) => new Date(t).toLocaleDateString('en-GB', { ...o, timeZone: 'Asia/Baku' });
    return (
      h1('Money', own ? 'Every job goes this way. Your part is an estimate: the payout statement is final.' : 'Full prices of your rides. Your part shows here once Ride2Room’s share is set.') +
      `<ol class="mw">${[
        [az(v(m.booked)), `Booked, not done yet (${m.booked.rides})`],
        [az(v(m.waiting)), `${K('payWait')} (${m.waiting.rides})`],
        [az(m.paid.yours), 'Paid to your bank'],
      ]
        .map(([x, b], i) => `<li style="--n:${i}"><b>${x} AZN</b><span>${b}</span></li>`)
        .join('')}</ol><div class="duo"><section><h2 class="t2">The last eight weeks</h2><ol class="bars" aria-label="Rides done each week, AZN">${wk
        .map((x, i) => `<li class="${i === 7 ? 'l' : x === mx && x > 0 ? 'm' : ''}"><b>${az(x)}</b><i style="--h:${(x / mx).toFixed(3)}"></i><span class="vh">AZN, rides done in the week to ${day(m.weeks[i].until, { day: 'numeric', month: 'long' })}</span></li>`)
        .join('')}</ol><div class="bx" aria-hidden="true">${m.weeks.map((w) => `<span>${day(w.until, { day: 'numeric', month: 'short' })}</span>`).join('')}</div><h2 class="t2">Paid</h2>${
        m.payouts.length
          ? `<ul class="ls">${m.payouts.map((x) => `<li><div><h3 class="t3">${day(x.at, { day: 'numeric', month: 'long' })}</h3><p>${x.rides} bookings</p></div><div class="e"><b class="nu">${az(x.yours)} AZN</b></div></li>`).join('')}</ul>`
          : '<p class="sub">No payouts yet. They start once Ride2Room takes real card payments.</p>'
      }</section></div>`
    );
  };

  /* ---------- reviews and level ---------- */
  // Real reviews of the company's finished rides (first name and initial only) and the numbers behind its level.
  let REVS = null;
  async function loadReviews() {
    REVS = await call('GET', '/api/v1/partner/reviews');
  }
  const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Asia/Baku' });
  const levelOf = (done) => {
    let lv = 1;
    for (const n of [2, 3]) if (N(`levels.${n}.bookings`) != null && done >= N(`levels.${n}.bookings`)) lv = n;
    return lv;
  };
  // The approved screen draws the reviews from PANEL_LIVE.reviews; only the old screen body is kept here, unused.
  // eslint-disable-next-line no-unused-vars
  const oldReviews = function () {
    const st = (n) => `<span class="str" role="img" aria-label="${n} of 5 stars">${[1, 2, 3, 4, 5].map((i) => `<svg viewBox="0 0 24 24" class="${i <= n ? 'on' : ''}" aria-hidden="true">${IC.star}</svg>`).join('')}</span>`;
    const s = REVS.stats;
    const lv = levelOf(s.completed);
    const need = lv < 3 ? N(`levels.${lv + 1}.bookings`) : null;
    const list = REVS.reviews.length
      ? `<ul class="ls" style="margin-top:14px">${REVS.reviews
          .map(
            (r, i) =>
              `<li style="grid-template-columns:1fr"><div><p style="color:var(--ink)">${st(r.stars)}</p><h3 class="t3" style="margin-top:4px">${esc(r.by)}, ${day(r.createdAt)}</h3>${r.text ? `<p style="color:var(--ink)">${esc(r.text)}</p>` : ''}${r.tags.length ? `<p class="sm mu">${r.tags.map(esc).join(', ')}</p>` : ''}${
                r.answer
                  ? `<p style="margin-top:8px;padding-left:16px;border-left:3px solid var(--gold)">Your answer: ${esc(r.answer)}</p>`
                  : me.role === 'driver'
                    ? ''
                    : `<p style="margin-top:10px">${btn('Answer once', `data-rep="${i}" aria-label="Answer the review of ${esc(r.by)}"`, 'outline', sm)}</p>`
              }</div></li>`,
          )
          .join('')}</ul>`
      : '<p class="sub" style="margin-top:14px">No reviews yet. Travellers can write one after each finished ride.</p>';
    const booked = s.offersSent ? `${s.offersBooked} of ${s.offersSent}` : 'No offers yet';
    return (
      h1('Reviews and level') +
      `<div class="duo"><section><p class="xl" style="margin-top:18px">${REVS.rating ?? '–'} <span class="mu" style="font:400 17px/26px var(--font-sans);letter-spacing:0">from ${REVS.count} review${REVS.count === 1 ? '' : 's'}</span></p>${list}</section><section class="st"><h2 class="t2">Your level</h2><div class="pn"><p class="t2" style="margin:0">Level ${lv} of 3</p><div class="lv"><i style="--p:${need ? Math.min(1, s.completed / need).toFixed(2) : 1}" aria-hidden="true"></i></div><p class="mu" style="margin-top:10px">${need ? K('levelNext', { have: s.completed, need }) : `${s.completed} rides done`}</p></div><h2 class="t2">What moves you up</h2>${dl([
        ['You answer in', s.answerMinutes == null ? 'No offers yet' : `${s.answerMinutes} minutes<small>${K('goodAnswer')}</small>`],
        ['Offers booked', booked],
        ['Rides done', String(s.completed)],
      ])}<p class="sm mu" style="margin-top:14px">${K('noShow')}</p></section></div>`
    );
  };
  addEventListener(
    'click',
    (e) => {
      const b = e.target.closest && e.target.closest('[data-rep]');
      if (!b || !me || !REVS || v !== 'reviews') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const r = REVS.reviews[+b.dataset.rep];
      if (!r) return;
      ask(
        'Your answer',
        '<p>You can write it only once.</p><div class="fv-control" style="margin-top:14px"><label class="fv-label" for="n-rep">Answer</label><textarea class="fv-input" id="n-rep" maxlength="500"></textarea></div>',
        'Put it under the review',
        () => {
          const text = document.getElementById('n-rep').value.trim();
          if (text.length < 2) return toast('Write a few words first');
          call('POST', `/api/v1/partner/reviews/${encodeURIComponent(r.id)}/answer`, { text }, key()).then(
            async () => {
              await loadReviews();
              live();
              draw();
              toast('Your answer is there');
            },
            (err) => toast(err.message),
          );
        },
      );
    },
    true,
  );

  /* ---------- real data for the new panel's screens (design HANDOFF.md, "Real data: window.PANEL_LIVE") ---------- */
  // Only what the server really has. Parts not built yet (chats, live map, papers, invite a company, price ranges) are
  // left out, so the page shows their empty state and never a sample.
  let OFFERS = [];
  const shortDay = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Baku' });
  function live() {
    if (S.kind !== 'car') return;
    const trip = (r) => r.trip || `${r.from} to ${r.to}`;
    const L = {
      quote: (r) => {
        const q = RULED[r.id];
        const c = q && CARS.find((x) => x.id === q.car);
        return q && c ? { az: q.az, c, rule: q.rule } : null;
      },
      won: OFFERS.filter((o) => o.status === 'taken').slice(0, 10).map((o) => [trip(o.request), `Booked, ${shortDay(o.request.pickupAt)}${o.wholeTrip ? ', part of a whole trip' : ''}`, String(o.total)]),
      lost: OFFERS.filter((o) => o.status === 'expired').slice(0, 10).map((o) => [trip(o.request), 'Not chosen, or the time ran out', String(o.total)]),
    };
    if (REVS) {
      const s = REVS.stats;
      const lvNow = levelOf(s.completed);
      const need = lvNow < 3 ? N(`levels.${lvNow + 1}.bookings`) : null;
      L.reviews = {
        rating: REVS.rating,
        count: REVS.count,
        list: REVS.reviews.map((r) => ({ by: r.by, date: day(r.createdAt), stars: r.stars, text: [r.text, r.tags.length ? r.tags.join(', ') : ''].filter(Boolean).join(' · '), answer: r.answer || '' })),
        level: { n: lvNow, done: s.completed, need: need || 0 },
        facts: [
          ['Offers booked', s.offersSent ? `${s.offersBooked} of ${s.offersSent}` : 'No offers yet'],
          ['Rides done', String(s.completed)],
        ],
      };
      if (s.answerMinutes != null) L.answerMinutes = s.answerMinutes;
      if (s.offersSent) L.offersBooked = [s.offersBooked, s.offersSent];
    }
    if (MONEY) {
      // The design's bars are money paid each week, the last one the next payment. Payouts start only with real card
      // payments, so until then every bar is 0; rides done but not paid show in "on hold" instead.
      L.weeks = MONEY.weeks.map((w, i) => {
        const to = Date.parse(w.until), from = to - 7 * 864e5;
        if (i === MONEY.weeks.length - 1) return 0; // nothing is ready to pay before real payments
        return Math.round(MONEY.payouts.filter((x) => Date.parse(x.at) > from && Date.parse(x.at) <= to).reduce((a, x) => a + (x.yours || 0), 0));
      });
      L.payments = MONEY.payouts.map((x) => ({ date: day(x.at), rides: x.rides, account: '', az: x.yours }));
    }
    // Whole trips from the planner (ADR 0040), in the shape of the design's PANEL_LIVE.way.
    L.way = WAYS;
    L.wayLess = WAYLESS;
    // Ride chats (ADR 0042): bookings with messages; a driver's own sign-in gets only their rides.
    L.chats = CHATS;
    L.earlier = EARLIER.map((x) => safe(x));
    if (REFER) L.refer = safe({ link: REFER.link.replace(/^https?:\/\//, ''), code: REFER.code, list: REFER.list });
    // The live map (ADR 0047): drivers at work, from their own phones. Without any, every driver shows "Not at work now".
    L.positions = POSITIONS.map((x) => safe({ ...x, id: shortId(x.id, 'demo-driver-') }));
    window.PANEL_LIVE = L;
  }

  /* ---------- live map (ADR 0047) ---------- */
  // Owners and office staff see their drivers at work; read when the map opens and every 30 seconds while it stays open.
  let POSITIONS = [];
  let mapTimer = 0;
  async function loadPositions() {
    if (!me || S.kind !== 'car' || (me.role !== 'owner' && me.role !== 'staff')) return;
    const r = await call('GET', '/api/v1/partner/positions').catch(() => null);
    if (!r) return;
    const was = JSON.stringify(POSITIONS);
    POSITIONS = r.positions;
    if (JSON.stringify(POSITIONS) !== was) (live(), draw());
  }
  function watchMap() {
    clearInterval(mapTimer);
    if (!/^#drivers/.test(location.hash)) return;
    loadPositions();
    mapTimer = setInterval(() => (document.hidden ? 0 : loadPositions()), 30_000);
  }
  addEventListener('hashchange', watchMap);

  /* ---------- invite links (ADR 0046) ---------- */
  // /partner?by=CODE: kept for this visit, so the code survives the sign-in and join steps.
  function inviteCode() {
    const q = new URLSearchParams(location.search).get('by');
    try {
      if (q && /^[A-Za-z0-9]{4,16}$/.test(q)) sessionStorage.setItem('r2r-by', q.toUpperCase());
      return sessionStorage.getItem('r2r-by');
    } catch {
      return q && /^[A-Za-z0-9]{4,16}$/.test(q) ? q.toUpperCase() : null;
    }
  }
  inviteCode();

  /* ---------- ride chat with the traveller (ADR 0042) ---------- */
  let CHATS = [];
  async function loadChats() {
    const x = await call('GET', '/api/v1/partner/chats').catch(() => null);
    if (x) CHATS = x.chats.map((c) => safe(c));
  }

  /* ---------- one price for the whole trip (ADR 0040) ---------- */
  let WAYS = [];
  let WAYLESS = 10;
  // The design removes S.sent[id] before telling us a price was taken back: the server ids are kept here.
  const WAY_OIDS = {};
  const townId = (name) => String(name || '').toLowerCase().replace(/ airport$/, '').replace(/[^a-z]+/g, '-');
  const duration = (m) => (m ? (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`) : '');
  function asWay(t) {
    const p0 = t.parts[0];
    const stop = [];
    for (const r of t.parts) for (const x of [r.from, r.to]) if (stop[stop.length - 1] !== townId(x)) stop.push(townId(x));
    return {
      id: t.tripId,
      ps: t.parts.map((r) => ({
        id: r.id,
        d: dayOff(r.pickupAt),
        h: hhmm(r.pickupAt),
        t: r.kind === 'hourly' ? `A driver in ${r.from}` : `${r.from} to ${r.to}`,
        km: r.kind === 'hourly' ? 20 * (r.hours || 1) : r.km || 0,
        min: r.kind === 'hourly' ? `${r.hours} h` : duration(r.minutes),
        az: r.fromRules ? r.fromRules.total : null,
        day: r.kind === 'hourly',
      })),
      stop: [...new Set(stop)],
      away: [...new Set(t.nights.map((n) => townId(n.town)).filter((x) => x !== 'baku'))],
      pp: t.people,
      lg: lugOf(p0.luggage),
      bg: p0.bags ? `${p0.bags} ${p0.bags === 1 ? 'bag' : 'bags'}` : 'None',
      cls: `${cap(p0.level)} ${CAR[p0.car] || p0.car}`,
      k: p0.car,
      lv: LV[p0.level] || 1,
      need: [...new Set(t.parts.flatMap((r) => needs(r).concat(otherBig(r.luggage))))],
      end: Date.parse(t.offersCloseAt),
      left: minsLeft(t.offersCloseAt),
    };
  }
  async function loadWay() {
    if (me.role === 'driver') return;
    const x = await call('GET', '/api/v1/partner/way/requests').catch(() => null);
    if (!x) return;
    WAYS = x.trips.map((t) => safe(asWay(t)));
    if (x.trips[0]) WAYLESS = x.trips[0].wayLessPercent;
    for (const t of x.trips)
      if (t.myWayOffer) {
        const w = t.myWayOffer;
        S.sent[t.tripId] = { az: w.total, pr: { ...w.shares }, sh: { ...w.shares }, sep: w.sep, note: '', at: '', oid: w.id, way: true };
        WAY_OIDS[t.tripId] = w.id;
      }
  }
  async function sendWay(id, o) {
    const c = CARS.find((x) => x.id === o.car);
    if (!c) throw Object.assign(new Error('Choose one of your cars for the trip'), { code: 'no_car' });
    const r = await call(
      'POST',
      `/api/v1/partner/way/requests/${encodeURIComponent(id)}/offers`,
      {
        total: Math.round(o.az),
        shares: Object.fromEntries(Object.entries(o.sh || {}).map(([k, v]) => [k, Math.round(v)])),
        carModel: c.t.split(',')[0].slice(0, 60),
        carYear: c.y,
        note: String(o.note || '').slice(0, 300),
        ...(o.sep ? { single: Object.fromEntries(Object.entries(o.pr || {}).filter(([, v]) => v > 0)) } : {}),
        luggageChecked: true,
      },
      key(),
    );
    WAY_OIDS[id] = r.id;
    if (S.sent[id]) S.sent[id].oid = r.id;
  }
  document.addEventListener('panel:do', (e) => {
    const d = e.detail || {};
    if (!me || S.kind !== 'car' || (d.do !== 'way' && d.do !== 'wayback')) return;
    const undo = async () => {
      const x = await call('GET', '/api/v1/partner/way/requests').catch(() => null);
      if (x) {
        WAYS = x.trips.map((t) => safe(asWay(t)));
        delete S.sent[d.id];
        for (const t of x.trips) if (t.myWayOffer) S.sent[t.tripId] = { az: t.myWayOffer.total, pr: { ...t.myWayOffer.shares }, sh: { ...t.myWayOffer.shares }, sep: t.myWayOffer.sep, note: '', at: '', oid: t.myWayOffer.id, way: true };
      }
      live();
      draw();
    };
    if (d.do === 'way' && d.offer) sendWay(d.id, d.offer).then(reloadRequests, (err) => (toast(err.message), undo()));
    if (d.do === 'wayback') {
      if (d.offer) return void sendWay(d.id, d.offer).then(() => {}, (err) => (toast(err.message), undo()));
      const oid = WAY_OIDS[d.id] || '';
      if (oid) call('DELETE', `/api/v1/partner/way/offers/${encodeURIComponent(oid)}`).then(reloadRequests, (err) => (toast(err.message), undo()));
    }
  });

  // Changes made in the new screens come as "panel:do" after the page has changed; the server decides.
  const reloadBookings = async () => {
    const bk = await call('GET', '/api/v1/partner/bookings').catch(() => null);
    if (!bk) return;
    for (const k of Object.keys(S.bk || {})) if (BK.car.some((b) => b.id === k)) delete S.bk[k];
    fill(BK.car, bk.bookings.filter((b) => b.status !== 'cancelled').map((b) => safe(asBooking(b))));
    earlierFrom(bk.bookings);
    live();
    draw();
  };
  const giveRide = (id, driver, car, anyway) =>
    rideCall(id, 'ride', { driverId: REAL[driver] || driver, carId: REAL[car] || car, ...(anyway ? { anyway: true } : {}) });
  document.addEventListener('panel:do', (e) => {
    const d = e.detail || {};
    if (!me || S.kind !== 'car') return;
    const x = d.data || d;
    if (d.do === 'give' || d.do === 'giveback') {
      if (!isReal(x.id)) return;
      if (!x.driver || !x.car) return reloadBookings(); // nothing to give back to: the server keeps the ride as it is
      giveRide(x.id, x.driver, x.car, d.do === 'giveback').then(
        () => {},
        (err) => {
          if (err.code === 'driver_busy' || err.code === 'car_busy')
            return ask('Another ride at that time', `<p>${esc(err.message)}</p>`, 'Give it anyway', () => {
              giveRide(x.id, x.driver, x.car, true).then(() => {}, (e2) => (toast(e2.message), reloadBookings()));
            }, 0, 'Choose again');
          toast(err.message);
          reloadBookings();
        },
      );
    }
    if (d.do === 'chat' && d.id && d.text)
      call('POST', `/api/v1/bookings/${encodeURIComponent(d.id)}/messages`, { text: String(d.text).slice(0, 500) }, key()).then(
        () => loadChats().then(() => (live(), draw())),
        (err) => (toast(err.message), loadChats().then(() => (live(), draw()))),
      );
  });

  /* ---------- notifications and work area, kept on the server (ADR 0038) ---------- */
  const NT_KEYS = ['push', 'mail', 'near', 'min', 'day', 'autoo', 'chat', 'paid'];
  let prefsReady = false;
  async function loadPrefs(kind) {
    const { notify } = await call('GET', '/api/v1/partner/notify-settings');
    S.nt = Object.fromEntries(NT_KEYS.map((k) => [k, notify[k]]));
    if ((kind === 'car' || kind === 'tour') && me.role !== 'driver') {
      const { area } = await call('GET', '/api/v1/partner/work-area');
      S.ar = { base: area.base, km: area.km, air: area.air, far: area.far };
    }
    prefsReady = true;
  }
  const bit = (x) => (x ? 1 : 0);
  const prefTimers = {};
  function savePref(what) {
    if (!me || !prefsReady) return;
    clearTimeout(prefTimers[what]);
    prefTimers[what] = setTimeout(() => {
      const n = S.nt || {};
      const a = S.ar || {};
      const req =
        what === 'notify'
          ? call('PUT', '/api/v1/partner/notify-settings', { push: bit(n.push), mail: bit(n.mail), near: bit(n.near), min: Math.min(20, Math.max(1, +n.min || 1)), day: bit(n.day), autoo: bit(n.autoo), chat: bit(n.chat), paid: bit(n.paid) })
          : call('PUT', '/api/v1/partner/work-area', { base: String(a.base || '').slice(0, 120), km: Math.min(500, Math.max(5, Math.round(+a.km || 60))), air: bit(a.air), far: bit(a.far) });
      req.then(
        () => {
          if (what === 'area') reloadRequests();
        },
        (err) => {
          toast(err.message);
          loadPrefs(S.kind).then(draw, () => {});
        },
      );
    }, 400);
  }
  const reloadRequests = async () => {
    if (S.kind !== 'car') return;
    const rq = await call('GET', '/api/v1/partner/requests').catch(() => null);
    if (!rq) return;
    fill(REQ.car, rq.requests.filter((r) => !r.myOffer || r.myOffer.status === 'active').map((r) => safe(asRequest(r))));
    fromRules(rq.requests);
    draw();
  };
  document.addEventListener('panel:do', (e) => {
    const d = e.detail || {};
    if (d.do === 'notify' || d.do === 'area') savePref(d.do);
  });
  // Taking an offer back.
  if (typeof A === 'object' && A && A.unsend) {
    const unsend = A.unsend;
    A.unsend = function () {
      const o = S.kind === 'car' && me && S.sent[arg];
      if (!o || !o.oid) return unsend.apply(this, arguments);
      const id = arg;
      call('POST', `/api/v1/partner/offers/${encodeURIComponent(o.oid)}/withdraw`, {}, key()).then(
        () => {
          delete S.sent[id];
          F = {};
          draw(1);
          toast('Your offer is taken back');
        },
        (err) => toast(err.message),
      );
    };
  }

  /* ---------- automatic prices ---------- */
  const LEVEL_OF = ['', 'economy', 'comfort', 'premium'];
  let autoReady = false;
  async function loadAuto() {
    if (me.role === 'driver') return;
    const { rules } = await call('GET', '/api/v1/partner/auto-prices');
    S.auto = rules.on;
    S.low = { sedan: rules.low.sedan, suv: rules.low.suv, van: rules.low.van };
    S.pkm = rules.perKm;
    S.hrs = rules.hours;
    autoReady = true;
  }
  let saving = null;
  function saveAuto() {
    if (!me || !autoReady || S.kind !== 'car') return;
    clearTimeout(saving);
    saving = setTimeout(() => {
      // The server uses the company's ready cars; these are sent only for a company with no cars on the server.
      const cars = CARS.filter((c) => c.ok).map((c) => ({ car: c.k, level: LEVEL_OF[c.lv] || 'economy', model: c.t.split(',')[0], year: c.y }));
      call('PUT', '/api/v1/partner/auto-prices', { on: !!S.auto, low: { sedan: +S.low.sedan, suv: +S.low.suv, van: +S.low.van }, perKm: +S.pkm, hours: S.hrs, cars }).then(
        (r) => {
          S.auto = r.rules.on;
          if (v === 'auto') toast(r.rules.on ? 'Saved. Prices go out by your rules' : 'Saved');
        },
        (err) => {
          toast(err.message);
          loadAuto().then(draw, () => {});
        },
      );
    }, 400);
  }
  // After the design has taken the change, the rules are saved.
  addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches && t.matches('[data-k="auto"], [data-low], [name="hrs"]')) saveAuto();
  });

  /* ---------- price rules and days off, kept on the server (ADR 0035) ---------- */
  // The design keeps rules in S.pr and days off in S.off; here they are filled from the server and saved back whole
  // after every change. The price on each request comes from the server too (request.fromRules).
  let rulesReady = false;
  let rulesSaved = '';
  let rulesTimer = null;
  const CLASS_OK = { sedan: [1, 2, 3], suv: [2, 3], van: [1, 2, 3] };
  const dayFromToday = (n) => new Date(Date.parse(bakuNow().toISOString().slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);
  const fromServerRule = (R) => ({
    id: R.id,
    n: R.name, // the design escapes it where it draws it
    on: R.on ? 1 : 0,
    from: R.from,
    to: R.to,
    both: R.both ? 1 : 0,
    min: R.minKm,
    max: R.maxKm,
    mode: R.mode === 'fixed' ? 'fix' : 'km',
    cls: Object.fromEntries(
      Object.entries(R.classes).map(([k, p]) => {
        const [car, level] = k.split('.');
        return [`${car}-${LV[level]}`, { s: p.start, k: p.perKm, m: p.low, f: p.fixed }];
      }),
    ),
    ret: R.returnPct,
    night: R.nightPct,
    seat: R.seat,
    sign: R.sign,
    days: R.days,
    h1: R.hoursFrom,
    h2: R.hoursUntil,
    lead: R.noticeHours,
    cars: R.cars.map((id) => shortId(id, 'demo-car-')),
  });
  const n0 = (x, max) => Math.max(0, Math.min(max, Math.round(+x || 0)));
  const toServerRule = (R) => ({
    id: String(R.id).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40) || 'rule',
    name: String(R.n || '').trim().slice(0, 40),
    on: !!R.on,
    from: R.from,
    to: R.to,
    both: !!R.both,
    minKm: n0(R.min, 2000),
    maxKm: Math.max(n0(R.min, 2000), n0(R.max, 2000)),
    mode: R.mode === 'fix' ? 'fixed' : 'km',
    classes: Object.fromEntries(
      Object.entries(R.cls || {})
        .map(([k, p]) => {
          const [car, lv] = k.split('-');
          return (CLASS_OK[car] || []).includes(+lv) ? [`${car}.${LEVEL_OF[+lv]}`, { start: n0(p.s, 10000), perKm: Math.max(0, Math.min(100, Math.round((+p.k || 0) * 100) / 100)), low: n0(p.m, 10000), fixed: n0(p.f, 10000) }] : null;
        })
        .filter(Boolean),
    ),
    returnPct: n0(R.ret, 50),
    nightPct: n0(R.night, 100),
    seat: n0(R.seat, 10000),
    sign: n0(R.sign, 10000),
    days: [...new Set((R.days || []).map((d) => n0(d, 6)))].length ? [...new Set((R.days || []).map((d) => n0(d, 6)))] : [0, 1, 2, 3, 4, 5, 6],
    hoursFrom: R.h1 || '',
    hoursUntil: R.h2 && R.h1 && R.h2 < R.h1 ? '' : R.h2 || '',
    noticeHours: n0(R.lead, 168),
    cars: (R.cars || []).map((id) => REAL[id] || id).filter((id) => CARS.some((c) => (c.realId || c.id) === id)),
  });
  const rulesPayload = () => ({
    rules: (S.pr || []).map(toServerRule),
    daysOff: (S.off || []).filter((o) => o[0] >= 0).map(([d, label]) => ({ day: dayFromToday(d), label: String(label || 'Day off').slice(0, 40) })),
  });
  async function loadRules() {
    S.pr = [];
    S.off = [];
    if (me.role === 'driver') return;
    const r = await call('GET', '/api/v1/partner/price-rules');
    S.pr = r.rules.map(fromServerRule);
    S.off = r.daysOff.map((d) => [dayOff(`${d.day}T12:00:00+04:00`), d.label]).filter((o) => o[0] >= 0);
    rulesSaved = JSON.stringify(rulesPayload());
    rulesReady = true;
  }
  function saveRulesSoon() {
    if (!me || !rulesReady || S.kind !== 'car' || me.role === 'driver') return;
    const now = JSON.stringify(rulesPayload());
    if (now === rulesSaved) return;
    clearTimeout(rulesTimer);
    rulesTimer = setTimeout(() => {
      const body = rulesPayload();
      const sent = JSON.stringify(body);
      call('PUT', '/api/v1/partner/price-rules', body).then(
        async () => {
          rulesSaved = sent;
          // New prices on the requests, from the server.
          const rq = await call('GET', '/api/v1/partner/requests').catch(() => null);
          if (rq) {
            fromRules(rq.requests);
            live();
            draw();
          }
        },
        (err) => {
          toast(err.message);
          loadRules().then(draw, () => {});
        },
      );
    }, 500);
  }
  // After every change the design draws again; a changed list is then saved.
  const drawBeforeRules = draw;
  // eslint-disable-next-line no-global-assign
  draw = function (...a) {
    const out = drawBeforeRules.apply(this, a);
    saveRulesSoon();
    return out;
  };
  // The server's price for each request, kept for the design's ready-to-send price.
  const RULED = {};
  function fromRules(list) {
    for (const k of Object.keys(RULED)) delete RULED[k];
    for (const r of list) if (r.fromRules) RULED[r.id] = { az: r.fromRules.total, car: shortId(r.fromRules.carId, 'demo-car-'), rule: r.fromRules.ruleId };
  }
  window.PANEL_RULED = RULED;

  /* ---------- an automatic price booked: the bags ---------- */
  addEventListener(
    'click',
    (e) => {
      const b = e.target.closest && e.target.closest('[data-ok]');
      if (!b || !me || S.kind !== 'car') return;
      const tick = document.getElementById('lg-ok');
      if (tick && !tick.checked) return; // the design says to tick it first
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = b.dataset.ok;
      call('POST', `/api/v1/partner/bookings/${id}/luggage`, { fits: true }, key()).then(
        () => {
          setb(id, { st: 1 });
          draw();
          toast('Confirmed. The traveller knows');
        },
        (err) => toast(err.message),
      );
    },
    true,
  );

  /* ---------- sign in, then the company ---------- */
  async function enter() {
    const r = await call('GET', '/api/v1/partner/me');
    me = r;
    window.FARVAY_RULES = r.rules || {};
    document.dispatchEvent(new Event('farvay:rules'));
    const kindBox = document.getElementById('kind');
    if (kindBox) (kindBox.closest('label, .fv-control, div') || kindBox).style.display = 'none';
    await load();
  }

  /* ---------- the other ways in (ADR 0037): Google, a password, a new password by emailed numbers ---------- */
  let resetFor = ''; // the email whose reset numbers the code step is waiting for
  async function opened() {
    await enter();
    Gate.to(1);
    setTimeout(() => go('today'), Gate.calm ? 0 : 1900);
  }
  function noAccess(who) {
    S.nm = who || '';
    go('noaccess');
  }
  const signFail = (w, t) => (window.PANEL_SIGN ? window.PANEL_SIGN.fail(w, t) : toast(t || 'That did not work. Try again.'));
  const tooMany = (err) => err.status === 429 && (err.message && /wait/i.test(err.message) ? err.message : 'Too many tries. Wait a few minutes, or get a code by email.');
  let busy = false;
  window.__partnerSign = async (what) => {
    if (busy) return;
    busy = true;
    try {
      if (what === 'google') {
        resetFor = '';
        const r = await call('POST', '/api/auth/sign-in/social', { provider: 'google', callbackURL: '/partner#today', errorCallbackURL: '/partner#signin', disableRedirect: true }).catch(() => null);
        if (r && r.url) location.href = r.url;
        else signFail('google');
        return;
      }
      if (what === 'password') {
        resetFor = '';
        const who = (document.getElementById('i-who') || {}).value?.trim() || '';
        const pw = (document.getElementById('i-pw') || {}).value || '';
        if (!/^\S+@\S+\.\S+$/.test(who)) return bad('#i-who', '#e-who', 'Type your work email, like name@company.com.');
        if (!pw) return bad('#i-pw', '#e-pw', 'Type your password.');
        email = who;
        F.who = who;
        try {
          await call('POST', '/api/auth/sign-in/email', { email: who, password: pw });
        } catch (err) {
          return signFail('password', tooMany(err) || undefined);
        }
        try {
          await opened();
        } catch (err) {
          await call('POST', '/api/auth/sign-out', {}).catch(() => {});
          if (err.code === 'not_a_partner') return noAccess(who);
          signFail('password', err.message);
        }
        return;
      }
      if (what === 'newpassword') {
        const otp = window.PANEL_SIGN && window.PANEL_SIGN.code();
        const pw = (document.getElementById('i-np') || {}).value || '';
        if (!resetFor || !otp) return go('forgot');
        if ([...pw].length < 12) return bad('#i-np', '#e-np', 'Use at least 12 characters.');
        try {
          await call('POST', '/api/auth/email-otp/reset-password', { email: resetFor, otp, password: pw });
        } catch (err) {
          if (err.code === 'PASSWORD_COMPROMISED') return bad('#i-np', '#e-np', 'This password is in a list of leaked passwords. Choose another one.');
          if (/PASSWORD_TOO/.test(err.code || '')) return bad('#i-np', '#e-np', 'Use 12 to 128 characters.');
          if (err.status === 429) return bad('#i-np', '#e-np', 'Too many tries. Wait a minute and try again.');
          // Wrong or old numbers: back to the code step to type them again.
          window.PANEL_SIGN && window.PANEL_SIGN.done();
          go('forgot');
          return toast('Those numbers did not work. Ask for new ones.');
        }
        const who = resetFor;
        resetFor = '';
        window.PANEL_SIGN && window.PANEL_SIGN.done();
        try {
          await call('POST', '/api/auth/sign-in/email', { email: who, password: pw });
          await opened();
          toast('Your new password is saved');
        } catch (err) {
          await call('POST', '/api/auth/sign-out', {}).catch(() => {});
          F.who = who;
          go('signin');
          toast(err.code === 'not_a_partner' ? err.message : 'Your new password is saved. Sign in with it.');
        }
      }
    } finally {
      busy = false;
    }
  };
  // The page has already moved on (to the code step, or "Thank you"); the server call follows here.
  document.addEventListener('panel:do', (e) => {
    const d = e.detail || {};
    if (d.do === 'forgot' && d.email) {
      resetFor = String(d.email).trim().toLowerCase();
      // The same answer whether or not the email has a company: the code step shows either way.
      call('POST', '/api/auth/email-otp/request-password-reset', { email: resetFor }).catch((err) => err.status === 429 && toast('Too many tries. Wait a minute and try again.'));
    }
    if (d.do === 'join') {
      const service = { car: 'transfer', room: 'hotel', tick: 'ticket', tour: 'tour' }[d.service] || 'transfer';
      const data = { service, company: d.company, email: d.email };
      // Came with another company's invite link (?by=CODE, ADR 0046).
      const by = inviteCode();
      if (by) data.referCode = by;
      for (const k of ['contactName', 'phone', 'size']) if (d[k]) data[k] = d[k];
      call('POST', '/api/v1/partner-applications', data, key()).catch((err) => {
        go('join');
        toast(err.message);
      });
    }
  });

  addEventListener(
    'submit',
    (e) => {
      const f = e.target;
      if (f.id === 'f-in') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const box = document.getElementById('i-who');
        const x = (box && box.value.trim()) || '';
        if (!/^\S+@\S+\.\S+$/.test(x)) return bad('#i-who', '#e-who', 'Type your work email, like name@company.com.');
        resetFor = '';
        email = x;
        F.tel = x;
        F.who = x;
        call('POST', '/api/auth/email-otp/send-verification-otp', { email: x, type: 'sign-in' }).then(
          () => go('code'),
          (err) => toast(err.status === 429 ? 'Too many tries. Wait a minute and try again.' : err.message),
        );
      }
      if (f.id === 'f-code') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const c = document.getElementById('i-code').value.replace(/\D/g, '');
        if (c.length !== 6) return bad('#i-code', '#e-code', 'The code has six numbers.');
        if (f.dataset.busy) return;
        f.dataset.busy = '1';
        (async () => {
          try {
            await call('POST', '/api/auth/sign-in/email-otp', { email: email || F.who || F.tel, otp: c });
          } catch (err) {
            delete f.dataset.busy;
            return bad('#i-code', '#e-code', err.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'That code is not right. Look at the newest email from Ride2Room.');
          }
          try {
            await opened();
          } catch (err) {
            await call('POST', '/api/auth/sign-out', {}).catch(() => {});
            if (err.code === 'not_a_partner') return noAccess(email || F.who);
            bad('#i-code', '#e-code', err.message);
          } finally {
            delete f.dataset.busy;
          }
        })();
      }
      if (f.id === 'f-scan' && ticketsLive()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const code = document.getElementById('i-scan').value.trim();
        if (!code) return;
        call('POST', '/api/v1/partner/tickets/check', { code }, key()).then(
          async (r) => {
            F.res = doorText(r);
            if (r.result === 'ok') await loadTickets();
            draw();
            const i = document.getElementById('i-scan');
            if (i) (i.value = ''), i.focus();
          },
          (err) => toast(err.message),
        );
      }
      if (f.id === 'f-offer' && hotelLive()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!F.az) return bad('#o-az', '#e-az', 'Type a price.');
        const id = arg;
        call('POST', `/api/v1/partner/hotel/price-questions/${id}`, { total: Number(F.az) }, key()).then(
          async () => {
            F = {};
            await loadHotel();
            go('requests');
            toast('Your lower price is with the traveller');
          },
          (err) => toast(err.message),
        );
      }
      if (f.id === 'f-offer' && me && S.kind === 'car') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!F.az) return bad('#o-az', '#e-az', 'Type a price.');
        const car = CARS.find((c) => c.id === F.car) || CARS[0];
        const id = arg;
        call('POST', `/api/v1/partner/requests/${id}/offers`, { total: Number(F.az), carModel: car.t.split(',')[0], carYear: car.y, ...(car.realId ? { carId: car.realId } : {}), luggageChecked: !!(document.getElementById('lg-ok') || {}).checked }, key()).then(
          (res) => {
            S.sent[id] = { az: F.az, car: car.id, at: new Date(Date.now() + 4 * 3600e3).toISOString().slice(11, 16), oid: res && res.offer && res.offer.id };
            F = {};
            draw(1);
            toast('Your offer is with the traveller');
          },
          (err) => toast(err.message),
        );
      }
    },
    true,
  );

  // The company switch in the design's header shows three sample companies; a signed-in partner sees only their own.
  addEventListener(
    'change',
    (e) => {
      if (me && e.target.id === 'kind') {
        e.stopImmediatePropagation();
        e.target.value = S.kind;
      }
    },
    true,
  );

  // A hotel with no lower price says so, and the question closes for the traveller at once.
  if (typeof A === 'object' && A && A.decline) {
    const decline = A.decline;
    A.decline = function () {
      if (!hotelLive()) return decline.apply(this, arguments);
      const id = arg;
      ask('No lower price?', '<p>The traveller hears at once that the shown price stays.</p>', 'No lower price', () => {
        call('POST', `/api/v1/partner/hotel/price-questions/${id}`, { total: null }, key()).then(
          async () => {
            await loadHotel();
            go('requests');
            toast('The traveller knows');
          },
          (err) => toast(err.message),
        );
      }, 0, 'Keep it');
    };
  }

  // "Send it again" on the code step.
  if (typeof A === 'object' && A) {
    const resend = A.resend;
    A.resend = () =>
      (resetFor
        ? call('POST', '/api/auth/email-otp/request-password-reset', { email: resetFor })
        : call('POST', '/api/auth/email-otp/send-verification-otp', { email: email || F.tel, type: 'sign-in' })
      ).then(
        () => (resend ? resend() : toast('A new code is on its way')),
        (err) => toast(err.status === 429 ? 'Too many tries. Wait a minute and try again.' : err.message),
      );
  }

  // Email codes have six numbers (the step can turn into SMS later without other changes here).
  new MutationObserver(() => {
    const c = document.getElementById('i-code');
    if (c && c.maxLength !== 6) c.maxLength = 6;
  }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });

  // "Sign out" in the menu goes to the sign-in step.
  addEventListener('hashchange', () => {
    if (me && viewOf(location.hash) === 'signin') {
      me = null;
      window.FARVAY_RULES = {};
      call('POST', '/api/auth/sign-out', {}).catch(() => {});
      location.reload();
    }
  });

  /* ---------- start ---------- */
  window.FARVAY_RULES = window.FARVAY_RULES || {};
  // Signed out, no sample company is named and the sample company switch is hidden.
  for (const k of Object.keys(KIND)) KIND[k].n = 'Your company';
  const kindBox = document.getElementById('kind');
  if (kindBox) (kindBox.closest('label, .fv-control, div') || kindBox).style.display = 'none';
  draw();
  // "Continue with Google" shows only when this server has Google sign-in switched on.
  document.head.insertAdjacentHTML('beforeend', '<style>html:not(.google-on) [data-pw-google],html:not(.google-on) .au-or{display:none!important}</style>');
  call('GET', '/api/v1/sign-in-ways').then((w) => w && w.google && document.documentElement.classList.add('google-on'), () => {});
  (async () => {
    const s = await call('GET', '/api/auth/get-session').catch(() => null);
    if (s && s.user && !s.user.isAnonymous) {
      try {
        await enter();
        const want = (window.__farvayWant || '').replace(/^#/, '');
        go(want && !OPEN.includes(viewOf(want)) ? want : 'today');
        return;
      } catch (err) {
        // Signed in (for example with Google), but this email is on no company's team.
        if (err.code === 'not_a_partner') return noAccess(s.user.email);
      }
    }
    route(true);
  })();
})();
