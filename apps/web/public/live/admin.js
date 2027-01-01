/*
 * Connects the approved admin panel to Ride2Room's server (ADR 0010).
 *
 * The panel keeps its look and steps. This script adds the real step where the design has it:
 *   - work email and a 6-number code      -> Better Auth email code
 *   - "Is it you?" / "Add this device"    -> passkey (face, fingerprint or screen lock); a code alone never opens it
 *   - "Get back in" with a backup code    -> /api/v1/admin/recover, then a new device
 *   - Your security: new backup codes, add a device, sign out everywhere else
 *   - the person's role and the team      -> /api/v1/admin/me and /api/v1/admin/staff; rules from the database
 * Every check is made again on the server; this script only follows what the server answers. Requests, bookings and
 * partners show real data (owners and support); Payments shows real card payments and refunds (owners and money).
 * Support shows the travellers' real cases ("Something is wrong"); answering and closing are real.
 * Reports show the last 30 days from real bookings and payments. "What Chista knows" and Reported are real.
 * The other pages (payouts, shares, content) still show the design's samples, keep nothing on the server,
 * and carry a "Sample data" note so nobody acts on them.
 *
 * Runs after the design's script and uses its globals: S, F, v, arg, A, route, draw, go, toast, ask, Gate.
 */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof A === 'undefined' || typeof route !== 'function') return;
  document.documentElement.dataset.live = 'on';
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  async function call(method, path, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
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

  /* ---------- who may see what ---------- */
  const GATE = ['signin', 'code', 'device', 'recover', 'lost'];
  let me = null;
  let freshUntil = 0;
  let freshMs = 5 * 60000;
  let email = '';
  const viewOf = (h) => (h.replace(/^#/, '') || 'signin').split('--')[0].replace(/-.*$/, '');
  const designRoute = route;
  // eslint-disable-next-line no-global-assign
  route = function (first) {
    if (!me && !GATE.includes(viewOf(location.hash)) && location.hash !== '#signin') history.replaceState(null, '', '#signin');
    return designRoute(first);
  };
  const ROLE = { owner: 'Owner', support: 'Support', money: 'Money', content: 'Content' };
  const shortName = (e) => {
    const n = e.split('@')[0].replace(/[._-]+/g, ' ').trim();
    return n.charAt(0).toUpperCase() + n.slice(1);
  };

  const showErr = (input, box, text) => {
    const i = $(input);
    const b = $(box);
    if (i) {
      i.setAttribute('aria-invalid', 'true');
      i.focus();
    }
    if (b) {
      b.textContent = text;
      b.hidden = false;
    }
  };
  const devErr = (text) => {
    let b = $('#e-dev');
    const btn = $('[data-a=device]');
    if (!b && btn) {
      b = document.createElement('p');
      b.className = 'err';
      b.id = 'e-dev';
      b.setAttribute('role', 'alert');
      btn.parentElement.after(b);
    }
    if (b) {
      b.textContent = text;
      b.hidden = false;
    }
    if (btn) btn.disabled = false;
  };

  /* ---------- open the panel once the server says so ---------- */
  async function open(to) {
    me = (await call('GET', '/api/v1/admin/me')).me;
    window.FARVAY_RULES = me.rules || {};
    document.dispatchEvent(new Event('farvay:rules'));
    S.see = ROLE[me.role] || 'Support';
    S.codes = me.codesLeft;
    S.sure = Date.now();
    freshUntil = new Date(me.session.freshUntil).getTime();
    freshMs = me.session.freshMinutes * 60000;
    S.dev = Array.from({ length: Math.max(1, me.devices) }, (_, i) => (i === 0 ? ['This device', 'Face, fingerprint or screen lock', 'now'] : ['Another device', 'Added before', 'earlier']));
    S.ppl = [['You', S.see]];
    lastUse = Date.now();
    if (me.role === 'owner') {
      try {
        const t = await call('GET', '/api/v1/admin/staff');
        S.ppl = t.staff.map((p) => [p.email === me.email ? 'You' : shortName(p.email), ROLE[p.role] || p.role, p.id]);
      } catch {
        /* the team list stays short */
      }
    }
    if (me.role === 'owner' || me.role === 'support') await loadWork();
    if (me.role === 'owner' || me.role === 'support') await loadSupport();
    if (me.role === 'owner' || me.role === 'support') await loadReported();
    if (me.role === 'owner' || me.role === 'support') await loadCars();
    if (me.role === 'owner' || me.role === 'content') await loadNotes();
    if (me.role === 'owner' || me.role === 'money') await loadMoney();
    if (me.role === 'owner' || me.role === 'money') await loadReports();
    await loadToday();
    if (me.role === 'owner') await loadChanges();
    if (me.role === 'owner') await loadAgents();
    const want = (window.__farvayWant || '').replace(/^#/, '');
    window.__farvayWant = '';
    go(to || (want && !GATE.includes(viewOf('#' + want)) ? want : 'dashboard'));
  }

  /* ---------- the team's work: real requests, bookings and companies (read only for now) ---------- */
  const unconfirmed = new Set(); // applications whose email the applicant has not confirmed yet
  let realWork = false;
  const SERVICE = { transfer: 'Rides', hotel: 'Hotels', ticket: 'Tickets', tour: 'Tours' };
  const bakuDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' }).format(d);
  const dayDiff = (d) => Math.round((Date.parse(bakuDay(d)) - Date.parse(bakuDay(new Date()))) / 86400000);
  const when = (iso) => {
    const d = new Date(iso);
    const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit' }).format(d);
    const n = dayDiff(d);
    if (n === 0) return `Today, ${t}`;
    if (n === 1) return `Tomorrow, ${t}`;
    if (n === -1) return `Yesterday, ${t}`;
    return `${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', weekday: 'short', day: 'numeric', month: 'short' }).format(d)}, ${t}`;
  };
  const fill = (arr, items) => {
    arr.length = 0;
    arr.push(...items);
  };
  // Every text from travellers or companies is escaped: the design puts these values into the page as HTML.
  async function loadWork() {
    let w;
    try {
      w = await call('GET', '/api/v1/admin/work');
    } catch {
      return; // the pages keep their samples and say so
    }
    if (typeof PART === 'undefined' || typeof REQS === 'undefined' || typeof BOOK === 'undefined') return;
    // Sample pages still running on samples (live trips, complaints) point to the sample companies: keep them, hidden from the lists.
    const samples = PART.filter((p) => !p.real).map((p) => ({ ...p, on: 0, gone: 1 }));
    const since = (d) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', month: 'long', year: 'numeric' }).format(new Date(d)) : '');
    unconfirmed.clear();
    for (const a of w.applications) if (!a.emailChecked) unconfirmed.add(a.id);
    fill(PART, [
      ...w.partners.map((p) => ({
        id: p.id,
        real: 1,
        n: esc(p.name) + (p.sample && !/\(sample\)/i.test(p.name) ? ' (sample)' : ''),
        s: SERVICE[p.service] || p.service,
        on: 1,
        lv: 1,
        sc: p.rating || 0,
        rv: p.reviews || 0,
        bk: p.bookings || 0,
        ans: 'New',
        no: 0,
        can: 0,
        since: since(p.since),
        of: '',
        tel: '',
        bal: 0,
        hold: 0,
        papers: [],
      })),
      ...w.applications.map((a) => ({
        id: 'app-' + a.id,
        real: 1,
        n: esc(a.company),
        s: SERVICE[a.service] || a.service,
        on: 0,
        sent: when(a.sentAt),
        ask: esc(a.contact || ''),
        // Staff can only let a company in after the applicant confirmed the email by signing in with it.
        of: esc([a.size, a.invitedBy ? `Invited by ${a.invitedBy}` : '', a.emailChecked ? '' : 'Email not confirmed yet'].filter(Boolean).join(' · ')),
        tel: '',
        papers: [],
      })),
      ...samples.filter((x) => !w.partners.some((p) => p.id === x.id)),
    ]);
    const t0 = typeof T0 === 'number' ? T0 : Date.now();
    fill(
      REQS,
      // Made-up demo requests (ADR 0039) stay out of the team's waiting list: nobody needs to act on them.
      w.requests.filter((r) => !r.demo).map((r) => ({
        id: r.id,
        t: esc(r.trip || `${r.from} to ${r.to}`),
        s: SERVICE[r.service] || 'Rides',
        who: esc(r.traveller),
        wh: when(r.at),
        d: esc(`${r.people} ${r.people === 1 ? 'person' : 'people'}, ${r.bags} ${r.bags === 1 ? 'bag' : 'bags'}, ${r.car}`),
        sug: '',
        // The design adds S.req[id].add to the time left; the server's closing time already holds it.
        left: Math.max(0, Math.round((Date.parse(r.offersCloseAt) - t0) / 60000) - (r.moreTime ? extra() : 0)),
        of: 'offerShort',
        offers: r.offers.map((o) => [o.partner, o.amount]),
        saw: 0,
      })),
    );
    const RIDE = { paid: 1, completed: 4 };
    const STAY = { waiting_hotel: 0, confirmed: 1 };
    fill(
      BOOK,
      w.bookings.map((b) => {
        const ride = b.service === 'transfer';
        const st = ride ? RIDE[b.status] : STAY[b.status];
        return {
          no: esc(b.ref),
          t: esc(b.title),
          s: SERVICE[b.service] || b.service,
          who: esc(b.traveller),
          p: b.partner,
          wh: when(b.at),
          day: dayDiff(new Date(b.at)),
          az: b.amount,
          st: st ?? 0,
          steps: ride ? 'c' : 'h',
          pay: { card: 'Card, paid', at_hotel: 'Pays at the hotel', cancelled: 'Cancelled. Any refund follows the rules' }[b.payment] || '',
          ...(st === undefined ? { off: 1, by: b.status === 'declined' ? 'the hotel' : 'the traveller or the partner', back: 0 } : {}),
        };
      }),
    );
    S.req = {};
    for (const r of w.requests) {
      const st = {};
      for (const p of r.reminded) st['r' + p] = 1;
      if (r.moreTime) st.add = extra();
      S.req[r.id] = st;
    }
    realWork = true;
  }
  /* ---------- money in and out: real card payments and refunds (read only) ---------- */
  const PAID = {
    captured: ['Paid', 'success'],
    authorized: ['Held on the card', 'info'],
    verified: ['Card checked', 'info'],
    failed: ['Card refused', 'danger'],
    pending: ['Waiting for the card', 'warning'],
    refunded: ['Paid back', 'info'],
    partly_refunded: ['Partly paid back', 'info'],
    voided: ['Let go', 'info'],
  };
  let realMoney = false;
  async function loadMoney() {
    if (typeof PAYS === 'undefined' || typeof REF === 'undefined') return;
    let m;
    try {
      m = await call('GET', '/api/v1/admin/money');
    } catch {
      return; // the page keeps its samples
    }
    fill(
      PAYS,
      m.payments.map((x) => {
        const [word, kind] = PAID[x.status] || [x.status, 'info'];
        return [esc(x.traveller), esc(x.ref), when(x.at), x.amount, esc(word), kind];
      }),
    );
    // Payments here are test payments until the payment provider is chosen, so no refund reaches a real bank.
    fill(
      REF,
      m.refunds.map((x) => [esc(x.traveller), esc(x.ref), esc(x.why), x.amount, 'Test, no real money']),
    );
    realMoney = true;
  }

  /* ---------- support: real cases from the account page's "Something is wrong" (ADR 0016) ---------- */
  let realSupport = false;
  const waits = (iso) => {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return m < 1 ? 'Now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
  };
  async function loadSupport() {
    let r;
    try {
      r = await call('GET', '/api/v1/admin/support');
    } catch {
      return;
    }
    if (typeof TICK === 'undefined') return;
    fill(
      TICK,
      r.cases.map((c) => ({
        id: c.id,
        real: 1,
        who: esc(c.traveller),
        r: 'Traveller',
        t: esc(`${c.why}. ${c.wish}. Case ${c.ref}`),
        w: waits(c.updatedAt),
        hot: c.urgent && c.status === 'open' ? 1 : 0,
        log: c.messages.map((m) => [m.from === 'traveller' ? 'u' : 'c', esc(m.text)]),
      })),
    );
    // Disagreements between a traveller and a company are not connected yet: none are shown rather than samples.
    if (typeof CASES !== 'undefined') for (const k of Object.keys(CASES)) delete CASES[k];
    S.tick = {};
    realSupport = true;
  }
  const isReal = (id) => typeof TICK !== 'undefined' && TICK.some((t) => t.id === id && t.real);
  document.addEventListener(
    'submit',
    async (e) => {
      if (e.target.id !== 'f-say' || !realSupport || !isReal(arg)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const i = $('#i-say');
      const text = (i.value || '').trim();
      if (text.length < 5) return toast('Write a few words');
      const id = arg;
      try {
        await call('POST', `/api/v1/admin/support/${encodeURIComponent(id)}/reply`, { text });
        i.value = '';
        await loadSupport();
        draw();
        toast('Sent. The traveller sees it on their account page, under Something is wrong');
      } catch (err) {
        if (err.code === 'session_ended') return away();
        failed(err);
      }
    },
    true,
  );
  const designClose = A.closet;
  A.closet = async function () {
    if (!realSupport || !isReal(arg)) return designClose();
    const id = arg;
    try {
      await call('POST', `/api/v1/admin/support/${encodeURIComponent(id)}/close`);
      await loadSupport();
      go('support');
      toast('Closed', async () => {
        await call('POST', `/api/v1/admin/support/${encodeURIComponent(id)}/reopen`).catch(failed);
        await loadSupport();
        draw();
      });
    } catch (err) {
      if (err.code === 'session_ended') return away();
      failed(err);
    }
  };
  const designGive = A.give;
  A.give = function () {
    if (!realSupport || !isReal(arg)) return designGive();
    toast('There is no agent on cases yet. Answer it, or close it when it is done');
  };

  /* ---------- content: what Chista knows, and reported reviews (ADR 0018) ---------- */
  let realNotes = false,
    realReported = false,
    noteSlugs = [];
  const dayOf = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', day: 'numeric', month: 'long' }).format(new Date(iso));
  async function loadNotes() {
    let r;
    try {
      r = await call('GET', '/api/v1/admin/content/notes');
    } catch {
      return;
    }
    if (typeof KNOWS === 'undefined') return;
    noteSlugs = r.notes.map((n) => n.slug);
    fill(
      KNOWS,
      r.notes.map((n) => [esc(n.title), n.body || 'Not written yet. Chista says nothing about this until it is.', n.changedAt ? dayOf(n.changedAt) : 'never']),
    );
    S.know = {};
    realNotes = true;
  }
  async function loadReported() {
    let r;
    try {
      r = await call('GET', '/api/v1/admin/reported');
    } catch {
      return;
    }
    if (typeof MOD === 'undefined') return;
    fill(
      MOD,
      r.reported.map((x) => ({ id: x.id, real: 1, k: 'Review', on: esc(x.on), by: `A traveller, ${x.stars} ${x.stars === 1 ? 'star' : 'stars'}`, x: esc(x.text || '(no words)'), why: esc(x.why), from: esc(x.from) })),
    );
    for (const k of Object.keys(S.mod || {})) if (!['c1', 'c2'].includes(k)) delete S.mod[k];
    realReported = true;
  }
  document.addEventListener(
    'click',
    async (e) => {
      const b = e.target.closest && e.target.closest('[data-know],[data-mod]');
      if (!b) return;
      if (b.dataset.know !== undefined && realNotes) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const i = +b.dataset.know,
          slug = noteSlugs[i];
        if (!slug) return;
        ask(
          KNOWS[i][0],
          `<div style="margin-top:14px"><div class="fv-control"><label class="fv-label" for="n-k">What Chista may say</label><textarea class="fv-input" id="n-k" rows="5" aria-describedby="h-nk"></textarea></div><p class="fv-hint" id="h-nk" style="margin-top:8px">Anyone can read written notes, travellers and their AI agents too. Write facts only, no private details.</p><p class="fv-error" id="e-nk" role="alert" hidden></p></div>`,
          'Save',
          async () => {
            const body = ($('#n-k').value || '').trim();
            try {
              await call('POST', `/api/v1/admin/content/notes/${encodeURIComponent(slug)}`, { body });
              await loadNotes();
              draw();
              toast('Saved. Chista and the public page use the newest version');
            } catch (err) {
              if (err.code === 'session_ended') return away();
              failed(err);
            }
          },
        );
        const t = $('#n-k');
        if (t) t.value = KNOWS[i][2] === 'never' ? '' : KNOWS[i][1];
        return;
      }
      if (b.dataset.mod !== undefined && realReported) {
        const [id, w] = b.dataset.mod.split('|');
        if (!MOD.some((m) => m.id === id && m.real)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const decision = w === 'Kept' ? 'keep' : 'down';
        try {
          await call('POST', `/api/v1/admin/reported/${encodeURIComponent(id)}`, { decision });
          await loadReported();
          draw();
          toast(decision === 'keep' ? 'It stays' : 'It is taken down and no longer counts', async () => {
            await call('POST', `/api/v1/admin/reported/${encodeURIComponent(id)}/undo`).catch(failed);
            await loadReported();
            draw();
          });
        } catch (err) {
          if (err.code === 'session_ended') return away();
          failed(err);
        }
      }
    },
    true,
  );

  /* ---------- car photos and papers: the team's check (ADR 0019; a new page from the panel's own parts, not yet reviewed by Del) ---------- */
  let CARCHECK = null;
  const carOne = {};
  const LEVEL = { economy: 'Economy', comfort: 'Comfort', premium: 'Premium' };
  const TYPE = { sedan: 'sedan', suv: 'SUV', van: 'van' };
  async function loadCars() {
    try {
      CARCHECK = (await call('GET', '/api/v1/admin/cars')).cars;
    } catch {
      CARCHECK = null;
    }
  }
  async function loadCar(id) {
    try {
      carOne[id] = await call('GET', `/api/v1/admin/cars/${encodeURIComponent(id)}`);
    } catch (err) {
      carOne[id] = { error: err.message || 'This car could not be opened.' };
    }
    if (typeof draw === 'function') draw();
  }
  // Each visit shows the photos as they are now: the company may have sent new ones meanwhile.
  addEventListener(
    'hashchange',
    () => {
      const m = location.hash.match(/^#partner-car\.(.+)$/);
      if (m) void loadCar(decodeURIComponent(m[1])); // draws again once the newest photos are in
      if (location.hash === '#partners--cars' && CARCHECK) void loadCars().then(() => typeof draw === 'function' && draw());
    },
    true,
  );
  if (typeof V !== 'undefined') {
    const designPartners = V.partners;
    V.partners = function (...a) {
      if (!CARCHECK) return designPartners.apply(this, a);
      const tab = ['Car photos', CARCHECK.length];
      if (arg !== 'cars') {
        // the design's two lists, with a third tab for car photos
        return designPartners.apply(this, a).replace(/(<nav class="tb" aria-label="Lists">[^]*?)(<\/nav>)/, `$1<a href="#partners--cars">${tab[0]} ${tab[1]}</a>$2`);
      }
      const head = designPartners.apply(this, a).match(/^[^]*?<nav class="tb" aria-label="Lists">[^]*?<\/nav>/);
      const top = head ? head[0].replace(/ aria-current="page"/g, '').replace(/<\/nav>$/, `<a href="#partners--cars" aria-current="page">${tab[0]} ${tab[1]}</a></nav>`) : h1('Partners', '');
      return (
        top +
        (CARCHECK.length
          ? `<ul class="ls">${CARCHECK.map(
              (c) =>
                `<li><div><h3 class="t3"><a href="#partner-car.${encodeURIComponent(c.id)}">${esc(c.model)}</a></h3><p>${esc(c.company)}. ${LEVEL[c.level] || ''} ${TYPE[c.car] || ''}, ${c.year}. ${esc(c.plate)}</p></div><div class="e">${
                  c.status === 'ready'
                    ? bdg(`${c.newPhotos} new ${c.newPhotos === 1 ? 'photo' : 'photos'}`, 'warning')
                    : c.takeAgain
                      ? bdg(`${c.takeAgain} to take again`, 'danger')
                      : c.missing.length
                        ? bdg(`${9 - c.missing.length} of 9 in`, 'warning')
                        : bdg('Ready to check', 'success')
                }</div></li>`,
            ).join('')}</ul>`
          : none('No cars to check', 'A new car comes here by itself once its company sends photos.'))
      );
    };
    const designPartner = V.partner;
    V.partner = function (...a) {
      if (!String(arg).startsWith('car.')) return designPartner.apply(this, a);
      const id = decodeURIComponent(String(arg).slice(4));
      const one = carOne[id];
      if (!one) {
        void loadCar(id);
        return h1('Car photos', 'Opening the car');
      }
      if (one.error) return h1('Car photos', esc(one.error)) + `<div class="act"><a class="fv-btn fv-btn--outline" href="#partners--cars">Back to the list</a></div>`;
      const c = one.car,
        missing = one.shots.filter((x) => !x.photo && !x.optional),
        again = one.shots.filter((x) => x.photo && x.photo.state === 'take_again'),
        waiting = one.shots.filter((x) => x.photo && x.photo.state === 'waiting');
      const can = !missing.length && !again.length && (c.status !== 'ready' || waiting.length);
      const STATE = { waiting: ['Not checked yet', 'warning'], checked: ['Checked', 'success'], take_again: ['Asked again', 'danger'] };
      return (
        (typeof bkl === 'function' ? bkl('Car photos', 'partners--cars') : '') +
        h1(esc(c.model), `${LEVEL[c.level] || ''} ${TYPE[c.car] || ''}, ${c.year}. ${esc(c.plate)}. ${c.status === 'ready' ? 'Ready: it gets requests.' : 'Waiting for the check: it gets no requests.'}`) +
        `<p class="sub">${missing.length ? `Still missing: ${missing.map((x) => esc(x.name)).join(', ')}.` : again.length ? 'The company is taking some photos again.' : 'Look at each photo: the car matches its level, it is clean, and the papers are readable and in date.'}</p>` +
        `<div class="act">${can ? btn(c.status === 'ready' ? 'The new photos are fine' : 'The car is ready', `data-car-ready="${esc(c.id)}"`) : ''}</div>` +
        `<ul class="ls">${one.shots
          .map((x) => {
            const ph = x.photo;
            const st = ph ? STATE[ph.state] : null;
            return `<li><div><h3 class="t3">${esc(x.name)}${x.shot === 9 ? ' <small>(only the team sees it)</small>' : ''}</h3>${
              ph
                ? `<a href="${esc(ph.url)}" target="_blank" rel="noopener"><img src="${esc(ph.url)}" alt="${esc(x.name)} of ${esc(c.model)}" width="320" height="240" loading="lazy" style="display:block;max-width:100%;height:auto;border-radius:12px;margin-top:8px;object-fit:cover"></a>${ph.note ? `<p class="sm">Our note: ${esc(ph.note)}</p>` : ''}`
                : `<p>${x.optional ? 'Only if the company has one.' : 'Not sent yet.'}</p>`
            }</div><div class="e">${st ? bdg(st[0], st[1]) : ''}${ph && ph.state === 'waiting' ? ` ${btn('Ask again', `data-car-again="${esc(c.id)}|${esc(ph.id)}"`, 'outline', sm)}` : ''}</div></li>`;
          })
          .join('')}</ul>`
      );
    };
  }
  document.addEventListener(
    'click',
    async (e) => {
      const b = e.target.closest && e.target.closest('[data-car-ready],[data-car-again]');
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (b.dataset.carReady) {
        const id = b.dataset.carReady;
        try {
          const r = await fresh(() => call('POST', `/api/v1/admin/cars/${encodeURIComponent(id)}/ready`));
          if (!r) return;
          await Promise.all([loadCars(), loadCar(id)]);
          toast('Checked. The car gets requests');
        } catch (err) {
          if (err.code === 'session_ended') return away();
          failed(err);
        }
        return;
      }
      const [id, photo] = b.dataset.carAgain.split('|');
      ask(
        'Ask for this photo again?',
        `<div style="margin-top:14px"><div class="fv-control"><label class="fv-label" for="n-ag">What to change (the company sees this)</label><textarea class="fv-input" id="n-ag" rows="3" maxlength="200"></textarea></div></div>`,
        'Ask again',
        () => {
          const note = ($('#n-ag').value || '').trim();
          if (note.length < 3) {
            $('#n-ag').setAttribute('aria-invalid', 'true');
            return false; // the dialog stays open
          }
          void (async () => {
            try {
              await call('POST', `/api/v1/admin/cars/${encodeURIComponent(id)}/photos/${encodeURIComponent(photo)}/again`, { note });
              await Promise.all([loadCars(), loadCar(id)]);
              toast('Asked. The company sees your note');
            } catch (err) {
              if (err.code === 'session_ended') return away();
              failed(err);
            }
          })();
        },
      );
    },
    true,
  );

  /* ---------- Community: reported posts, stories, comments and profiles (ADR 0041; below the design's Reported list) ---------- */
  let CREP = null,
    crepLoading = false;
  const CKIND = { post: 'Post', story: 'Story', comment: 'Comment', profile: 'Profile' };
  async function loadCommunityReports() {
    if (crepLoading) return;
    crepLoading = true;
    try {
      CREP = (await call('GET', '/api/v1/admin/community/reports')).reports;
    } catch {
      CREP = []; // content and money roles do not see this list
    }
    crepLoading = false;
    if (typeof draw === 'function') draw();
  }
  if (typeof V !== 'undefined') {
    const designReported = V.reported;
    V.reported = function (...a) {
      const out = designReported.apply(this, a);
      if (!CREP) {
        void loadCommunityReports();
        return out;
      }
      const list = CREP.length
        ? `<ul class="ls" style="margin-top:12px">${CREP.map((r) => {
            const t = r.target;
            const key = `${esc(r.kind)}|${esc(r.id)}`;
            const pics = (t.photos || [])
              .slice(0, 3)
              .map((ph) => `<img src="${esc(ph.url)}" alt="${esc(ph.alt)}" width="96" height="72" loading="lazy" style="border-radius:10px;object-fit:cover;margin:6px 6px 0 0">`)
              .join('');
            return `<li class="mo"><div><h3 class="t3">${r.reasons.map((x) => esc(x.reason) + (x.n > 1 ? ` (${x.n})` : '')).join(', ')}</h3><p>${CKIND[r.kind] || 'Post'} by ${t.author ? esc(t.author.name) : 'a traveller'}${t.place ? `, ${esc(t.place)}` : ''}. ${r.reports} ${r.reports === 1 ? 'report' : 'reports'}${t.hidden ? '. Hidden until you decide' : ''}</p>${t.text ? `<blockquote>${esc(t.text)}</blockquote>` : ''}${pics ? `<div>${pics}</div>` : ''}${r.notes.length ? `<p class="sm">They wrote: ${r.notes.map((n) => `“${esc(n)}”`).join(' ')}</p>` : ''}</div><div class="e rw">${btn('Keep it', `data-cmod="${key}|keep" aria-label="Keep this ${esc((CKIND[r.kind] || 'post').toLowerCase())}"`, 'outline', sm)}${btn('Take it down', `data-cmod="${key}|remove" aria-label="Take down this ${esc((CKIND[r.kind] || 'post').toLowerCase())}"`, 'primary', sm)}</div></li>`;
          }).join('')}</ul>`
        : none('No community reports', 'Reported posts, stories, comments and profiles come here.');
      return out + `<h2 class="t2" style="margin-top:28px">Community</h2><p class="sub sm">Who reported stays private. Three reports hide a post or comment until you decide. Both choices are recorded with your name.</p>` + list;
    };
  }
  addEventListener('hashchange', () => location.hash === '#reported' && CREP && void loadCommunityReports(), true);
  document.addEventListener(
    'click',
    async (e) => {
      const b = e.target.closest && e.target.closest('[data-cmod]');
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const [kind, id, decision] = b.dataset.cmod.split('|');
      try {
        await call('POST', '/api/v1/admin/community/reports', { kind, id, decision });
        await loadCommunityReports();
        toast(decision === 'keep' ? 'It stays, and shows again if it was hidden' : 'Taken down. It stays hidden');
      } catch (err) {
        if (err.code === 'session_ended') return away();
        failed(err);
        await loadCommunityReports();
      }
    },
    true,
  );

  /* ---------- change log: what the team did, from the append-only events (ADR 0052) ---------- */
  let changes = null;
  async function loadChanges() {
    try {
      changes = (await call('GET', '/api/v1/admin/changes')).changes;
    } catch {
      changes = null;
      return;
    }
    if (typeof V === 'undefined' || typeof h1 !== 'function' || typeof tbl !== 'function') return;
    const when = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t));
    V.changes = () =>
      h1('Change log', 'Who changed what, and when. Nobody can edit or delete it, not even the owner.') +
      (changes.length
        ? `<div style="margin-top:22px">${tbl('Changes', [['What'], ['Who'], ['On'], ['When']], changes.map((c) => [esc(c.what), esc(c.who), esc(c.on), when(c.at)]))}</div>`
        : none('Nothing yet', 'What the team does shows up here.'));
  }

  /* ---------- AI agents: what really runs today (ADR 0054) ---------- */
  let agentsData = null;
  async function loadAgents() {
    try {
      agentsData = await call('GET', '/api/v1/admin/agents');
    } catch {
      agentsData = null;
      return;
    }
    if (typeof V === 'undefined' || typeof h1 !== 'function') return;
    const li = (a, b) => `<li><div><h3 class="t3">${esc(a)}</h3><p>${esc(b)}</p></div></li>`;
    const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
    V.agents = () => {
      const c = agentsData.chista;
      const reader =
        c.reader === 'claude'
          ? `Reads travellers’ requests with Claude, inside the daily limits. Today: ${n(c.today.reads, 'request', 'requests')} from ${n(c.today.people, 'person', 'people')}, ${c.today.paid} of them by Claude.`
          : `Reads travellers’ requests with written rules until the Claude key is added. Today: ${n(c.today.reads, 'request', 'requests')} from ${n(c.today.people, 'person', 'people')}.`;
      return (
        h1('AI agents', 'What runs today, from the server. Agents not built yet are shown as such: their work comes to a person.') +
        `<div class="duo" style="margin-top:14px"><section><ul class="ls">` +
        li('Chista, the travel assistant', reader) +
        li('Support agent', `Not built yet. Every case comes to a person: ${n(agentsData.support.casesOpen, 'case is', 'cases are')} open now.`) +
        li('The watcher', 'Not built yet. Nobody is warned automatically when a driver is late.') +
        `</ul><h2 class="t2">What Chista may say</h2><ul class="ls">` +
        li(`${n(c.notes, 'note', 'notes')}`, 'Written by the team under Cities and content.') +
        `</ul></section><section class="st"><h2 class="t2">Limits each day</h2><ul class="ls">` +
        li('Requests one person may have read', String(c.limits.readsPerDay)) +
        li('Reads by Claude for one person', String(c.limits.paidPerDay)) +
        li('Reads by Claude for everyone', String(c.limits.paidPerDayAll)) +
        li('Yesterday', `${n(c.yesterday.reads, 'request', 'requests')} read, ${c.yesterday.paid} by Claude.`) +
        `</ul></section></div>`
      );
    };
  }

  /* ---------- Today: real bookings, rides under way and what needs a person (ADR 0051) ---------- */
  let todayData = null;
  async function loadToday() {
    try {
      todayData = await call('GET', '/api/v1/admin/today');
    } catch {
      todayData = null;
      return;
    }
    if (typeof V === 'undefined' || typeof h1 !== 'function') return;
    const money = (n) => (typeof az === 'function' ? az(n) : `${n} AZN`);
    const short = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`));
    V.dashboard = () => {
      const t = todayData;
      const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
      const needs = ['owner', 'support'].includes(me.role) ? t.needs : []; // cases and requests are the support team's work
      const tiles = [
        ['Bookings', String(t.bookingsToday), '<a href="#bookings">See them</a>'],
        ...(t.money ? [['Travellers paid', money(t.money.paidToday), 'Online, test payments until a provider is chosen']] : []),
        ['Under way now', String(t.underWay), 'Rides with a driver on the way or on board'],
        ['Open cases', String(t.agents.casesOpen), '<a href="#support">Support</a>'],
      ];
      const w = t.perDay.map((d) => d.bookings);
      const bars14 = typeof bars === 'function' ? bars(w, 'Bookings each day', 'bookings', t.perDay.map((d) => short(d.day))) : '';
      return (
        h1('Today', `${esc(when.replace(' at ', ', '))} in Baku`) +
        (needs.length
          ? `<h2 class="vh">Needs a person</h2><ul class="now">${needs.map((x) => `<li><div><h3 class="t3">${esc(x.title)}</h3><p>${esc(x.text)}</p></div><a class="fv-btn fv-btn--primary" href="#${encodeURI(x.link)}">Open</a></li>`).join('')}</ul>`
          : none('Nothing waits for you', 'No urgent case and no request close to its pickup without an offer.')) +
        `<h2 class="t2">So far today</h2><dl class="nm">${tiles.map(([a, b, c]) => `<div><dt>${a}</dt><dd><b>${b}</b><span>${c}</span></dd></div>`).join('')}</dl>` +
        `<div class="duo"><section><h2 class="t2">Bookings, the last 14 days</h2>${w.some(Boolean) ? bars14 : '<p class="sub">No bookings in the last 14 days yet.</p>'}</section>` +
        `<section><h2 class="t2">Today, from Chista and support</h2><dl class="dl"><div><dt>Requests Chista read</dt><dd>${t.agents.requestsRead}</dd></div><div><dt>Cases opened</dt><dd>${t.agents.casesOpened}</dd></div></dl></section></div>`
      );
    };
  }

  /* ---------- reports: the last 30 days from real bookings and payments (ADR 0017) ---------- */
  let rep = null;
  async function loadReports() {
    try {
      rep = await call('GET', '/api/v1/admin/reports');
    } catch {
      rep = null;
      return;
    }
    if (typeof V === 'undefined' || typeof h1 !== 'function' || typeof tbl !== 'function') return;
    const money = (n) => (typeof az === 'function' ? az(n) : `${n} AZN`);
    const SV = { transfer: 'Rides', hotel: 'Hotels', ticket: 'Tickets', tour: 'Tours' };
    V.reports = () => {
      const until = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', day: 'numeric', month: 'long' }).format(new Date(rep.until));
      const top = rep.way[0].count || 1;
      return (
        h1('Reports', `The last 30 days, until ${until}`, btn('Download the table', 'data-a="file"', 'outline', sm)) +
        `<h2 class="t2">From a request to a booking</h2><ol class="fu">${rep.way
          .map(
            (w, i) =>
              `<li><span>${esc(w.step)}</span><i style="--p:${(w.count / top).toFixed(3)}" aria-hidden="true"></i><b>${w.count}</b><small>${i && rep.way[i - 1].count ? `${Math.round((w.count / rep.way[i - 1].count) * 100)}% of the step before` : ''}</small></li>`,
          )
          .join('')}</ol><p class="sub">Visits and searches come once web analytics is set up. Until a payment provider is chosen, payments are test payments.</p>` +
        `<h2 class="t2">Money by service</h2>` +
        tbl(
          'Money by service',
          [['Service'], ['Bookings', 1], ['Travellers paid online', 1], ['Ride2Room kept, estimate', 1], ['A usual booking', 1]],
          [
            ...rep.services.map((x) => [x.service, x.bookings, money(x.paid), x.keptEstimate === null ? 'Share not set' : money(x.keptEstimate), money(x.usual)]),
            ['All', rep.total.bookings, money(rep.total.paid), rep.total.keptEstimate === null ? 'Share not set' : money(rep.total.keptEstimate), ''],
          ],
        ) +
        (rep.hotelsAtDesk ? `<p class="sub sm">${rep.hotelsAtDesk} hotel ${rep.hotelsAtDesk === 1 ? 'stay is' : 'stays are'} paid at the hotel, so not in the money above.</p>` : '') +
        `<h2 class="t2">Partners</h2>` +
        tbl(
          'Partners',
          [['Partner'], ['Service'], ['Bookings', 1], ['Rating', 1], ['Complaints', 1]],
          rep.partners.map((p) => [
            `<a href="#partner-${encodeURIComponent(p.id)}">${esc(p.name)}</a>`,
            SV[p.service] || esc(p.service),
            p.bookings,
            p.rating ? (p.rating / 10).toFixed(1) : 'New',
            p.complaints,
          ]),
        )
      );
    };
  }
  const designFile = A.file;
  A.file = function () {
    if (!rep || viewOf(location.hash) !== 'reports') return designFile();
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Service', 'Bookings', 'Travellers paid online (AZN)', 'Ride2Room kept, estimate (AZN)', 'A usual booking (AZN)'],
      ...rep.services.map((x) => [x.service, x.bookings, x.paid, x.keptEstimate ?? '', x.usual]),
      [],
      ['Partner', 'Service', 'Bookings', 'Rating', 'Complaints'],
      ...rep.partners.map((p) => [p.name, p.service, p.bookings, p.rating ? p.rating / 10 : '', p.complaints]),
    ];
    // A cell that starts like a formula is kept as text, so a spreadsheet never runs it.
    const safe = (v) => (/^\s*[=+\-@\t\r]/.test(String(v)) ? `'${v}` : v);
    const blob = new Blob([lines.map((l) => l.map((v) => q(safe(v))).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ride2room-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const extra = () => Number((window.FARVAY_RULES || {})['limits.extraMinutes']) || 0;
  const reload = async () => {
    await loadWork();
    draw();
  };

  /* ---------- the work buttons that are connected (each one is recorded on the server with your name) ---------- */
  document.addEventListener(
    'click',
    async (e) => {
      const b = e.target.closest && e.target.closest('[data-rem]');
      if (!b || !realWork || viewOf(location.hash) !== 'request') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = arg;
      b.disabled = true;
      try {
        await call('POST', `/api/v1/admin/requests/${encodeURIComponent(id)}/remind`, { partner: b.dataset.rem });
        S.req[id] = { ...(S.req[id] || {}), ['r' + b.dataset.rem]: 1 };
        draw();
        toast('Reminded. Their team has an email');
      } catch (err) {
        b.disabled = false;
        if (err.code === 'session_ended') return away();
        failed(err);
      }
    },
    true,
  );
  document.addEventListener(
    'submit',
    (e) => {
      if (e.target.id !== 'f-off' || !realWork) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toast('Not connected yet. Ask the company to send the price in its panel');
    },
    true,
  );
  const designMore = A.more;
  A.more = async function () {
    if (!realWork) return designMore();
    const id = arg;
    try {
      const r = await call('POST', `/api/v1/admin/requests/${encodeURIComponent(id)}/more-time`);
      await reload();
      toast(`${r.minutes} minutes more for offers`);
    } catch (err) {
      if (err.code === 'session_ended') return away();
      failed(err);
    }
  };
  const appId = (id) => (String(id).startsWith('app-') ? String(id).slice(4) : null);
  const designLetin = A.letin;
  A.letin = async function () {
    const id = appId(arg);
    if (!realWork || !id) return designLetin();
    if (unconfirmed.has(id))
      return toast('Not yet: the applicant has not confirmed the email. They do that by signing in with it on Ride2Room.');
    try {
      const r = await fresh(() => call('POST', `/api/v1/admin/applications/${encodeURIComponent(id)}/approve`));
      if (!r) return;
      await loadWork();
      go('partners');
      toast('They can take requests now. They have an email');
    } catch (err) {
      failed(err);
    }
  };
  const designRefuse = A.refuse;
  A.refuse = function () {
    const id = appId(arg);
    if (!realWork || !id) return designRefuse();
    const n = P(arg).n;
    ask(
      `Say no to ${n}?`,
      rad('rw', ['Papers are not real', 'No insurance', 'Too few cars or rooms', 'We have enough for now']) + '<p>They get an email with the reason.</p>',
      'Say no',
      async () => {
        try {
          await call('POST', `/api/v1/admin/applications/${encodeURIComponent(id)}/decline`, { reason: val('rw') });
          await loadWork();
          go('partners--new');
          toast('They have an email with the reason');
        } catch (err) {
          failed(err);
        }
      },
      1,
    );
  };

  async function nextStep() {
    const n = await call('GET', '/api/v1/admin/next');
    if (n.step === 'open') return open();
    // A first device (invitation) or one added after another owner reset this person's devices.
    if (n.step === 'add-device') return go('device--welcome');
    if (n.step === 'confirm-device') return go('device');
    return go('signin');
  }

  /* ---------- the sign-in steps ---------- */
  document.addEventListener(
    'submit',
    async (e) => {
      const f = e.target;
      if (!['f-in', 'f-code', 'f-rec'].includes(f.id)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const btn = f.querySelector('button[type=submit]');
      if (btn) btn.disabled = true;
      try {
        if (f.id === 'f-in') {
          const x = $('#i-em').value.trim().toLowerCase();
          if (!/^\S+@\S+\.\S{2,}$/.test(x)) return showErr('#i-em', '#e-em', 'Type your whole work email, like name@company.com.');
          email = x;
          F.em = x;
          // The page never says whether this email is on the team: the answer looks the same either way.
          await call('POST', '/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }).catch(() => null);
          return go('code');
        }
        if (f.id === 'f-code') {
          const c = $('#i-code').value.replace(/\s/g, '');
          if (!/^\d{6}$/.test(c)) return showErr('#i-code', '#e-code', 'The code has six numbers.');
          try {
            await call('POST', '/api/auth/sign-in/email-otp', { email: email || F.em, otp: c });
          } catch {
            return showErr('#i-code', '#e-code', 'That code is not right, or it is too old. Ask for a new one.');
          }
          try {
            return await nextStep();
          } catch (err) {
            await call('POST', '/api/auth/sign-out', {}).catch(() => null);
            return showErr('#i-code', '#e-code', err.status === 403 ? 'This email cannot open the admin panel.' : err.message);
          }
        }
        if (f.id === 'f-rec') {
          const x = $('#i-rec').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
          if (x.length !== 8) return showErr('#i-rec', '#e-rec', 'A backup code has eight letters and numbers.');
          try {
            await call('POST', '/api/v1/admin/recover', { code: x });
          } catch (err) {
            if (err.code === 'code_too_old' || err.status === 401) return go('signin');
            return showErr('#i-rec', '#e-rec', err.status === 429 ? 'Too many tries. Wait 15 minutes.' : 'That backup code does not work.');
          }
          return go('device--new');
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    true,
  );

  /* ---------- the device check ---------- */
  A.device = async function () {
    const b = $('[data-a=device]');
    if (!b || b.disabled) return;
    b.disabled = true;
    const adding = arg === 'new' || arg === 'welcome';
    try {
      if (adding) await window.farvayDevice.addDevice('This device');
      else await window.farvayDevice.confirmDevice();
    } catch (err) {
      if (err && err.name === 'NotAllowedError') return devErr('The check was stopped. Try again.');
      if (err && err.status === 401) return go('signin');
      return devErr(adding ? 'This device could not be added. Sign in again and try once more.' : 'This device is not one of yours. Use the one you added, or a backup code.');
    }
    b.textContent = 'You are in';
    if (typeof Gate !== 'undefined') Gate.to(1);
    try {
      await open(adding ? 'security' : undefined);
      toast(adding ? 'You are in. Save your backup codes now' : 'You are in');
    } catch (err) {
      devErr(err.message);
    }
  };

  async function checkAgain() {
    await window.farvayDevice.confirmDevice();
    S.sure = Date.now();
    freshUntil = Date.now() + freshMs;
  }

  /* ---------- sensitive actions: the server asks for a fresh device check, then we try again ---------- */
  async function fresh(fn) {
    try {
      return await fn();
    } catch (err) {
      if (err.code === 'session_ended') {
        me = null;
        go('signin--away');
        return null;
      }
      if (err.code !== 'fresh_check_needed') throw err;
      await checkAgain();
      return fn();
    }
  }
  const failed = (err) => toast(err && err.message ? err.message : 'That did not work. Try again.');

  A.codes = function () {
    ask(
      'Make new backup codes?',
      '<p>The old codes stop working. We check with your face, your fingerprint or the screen lock first.</p>',
      'Make new codes',
      async () => {
        try {
          const r = await fresh(() => call('POST', '/api/v1/admin/backup-codes'));
          if (!r) return;
          S.codes = r.codes.length;
          draw();
          const list = r.codes.map((c) => `<li>${esc(c)}</li>`).join('');
          setTimeout(
            () =>
              ask(
                'Your ten backup codes',
                `<p>Save them outside this computer, in a password manager or on paper. We show them once, and the old ones stopped working.</p><ul class="bc9">${list}</ul>`,
                'I saved them',
                () => {},
                0,
                '',
              ),
            50,
          );
        } catch (err) {
          failed(err);
        }
      },
    );
  };

  A.adddev = async function () {
    try {
      // One more device needs a recent device check; ask for it first when the last one is too old.
      if (Date.now() > freshUntil - 15000) await checkAgain();
      try {
        await window.farvayDevice.addDevice('Another device');
      } catch (err) {
        if (err.code !== 'device_add_not_allowed') throw err;
        await checkAgain();
        await window.farvayDevice.addDevice('Another device');
      }
      S.dev.push(['New device', 'Face, fingerprint or screen lock', 'now']);
      draw();
      toast('Added. It opens the panel from now on');
    } catch (err) {
      failed(err);
    }
  };

  const designOutAll = A.outall;
  A.outall = async function () {
    try {
      await call('POST', '/api/v1/admin/sign-out-others');
      designOutAll();
    } catch (err) {
      failed(err);
    }
  };

  /* ---------- the session ends on the server when unused: show "you were away" ----------
   * Only real use keeps the panel open: a click, a key or a touch on the page renews the session (at most once a
   * minute); otherwise the minute check only asks whether the session is still open and does not count as use. */
  let lastUse = 0;
  let lastRenew = 0;
  const used = () => {
    lastUse = Date.now();
  };
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((t) => document.addEventListener(t, used, { capture: true, passive: true }));
  const away = () => {
    me = null;
    go('signin--away');
  };
  setInterval(async () => {
    if (!me) return;
    const active = !document.hidden && lastUse > lastRenew && Date.now() - lastUse < 60000;
    try {
      if (active) {
        lastRenew = Date.now();
        await call('GET', '/api/v1/admin/me');
      } else await call('GET', '/api/v1/admin/session');
    } catch (err) {
      if (err.code === 'session_ended' || err.status === 401) away();
    }
  }, 60000);

  /* ---------- work pages not yet connected: say clearly that they show samples ---------- */
  const REAL = ['signin', 'code', 'device', 'recover', 'lost', 'security', 'person'];
  const WORK = ['requests', 'request', 'bookings', 'booking', 'partners', 'partner'];
  const designDraw = draw;
  // eslint-disable-next-line no-global-assign
  draw = function (...a) {
    const out = designDraw.apply(this, a);
    const h = location.hash.replace(/^#/, '');
    if (me && !REAL.includes(viewOf('#' + h)) && h !== 'settings--people') {
      const m = $('#main');
      if (m && !m.querySelector('.sample-note')) {
        const n = document.createElement('p');
        n.className = 'sample-note';
        n.setAttribute('role', 'note');
        n.textContent =
          realWork && WORK.includes(viewOf('#' + h))
            ? 'Real requests, bookings and companies. Remind, more time, letting a company in and saying no are real and recorded with your name. Other buttons, money, papers and shares are still samples.'
            : realReported && viewOf('#' + h) === 'reported'
              ? 'Real reviews to look at: ones with contact details, and one-star reviews. Keep it or take it down; both are recorded with your name.'
              : realNotes && h === 'content--chista'
                ? 'Real notes. Chista will use the newest version of each once it is switched on. Cities and places are still samples.'
                : rep && viewOf('#' + h) === 'reports'
              ? 'Real numbers from bookings and payments of the last 30 days. Payments are test payments until the payment provider is chosen.'
              : realSupport && ['support', 'ticket'].includes(viewOf('#' + h))
              ? 'Real cases from travellers. Your answers and closing are real: the traveller sees them in their account, signed "Ride2Room support".'
              : agentsData && viewOf('#' + h) === 'agents'
              ? 'Real: what Chista read today and the limits set on the server.'
              : changes && viewOf('#' + h) === 'changes'
              ? 'Real: every step the team took, from the record that nobody can change.'
              : todayData && viewOf('#' + h) === 'dashboard'
              ? 'Real bookings, rides and cases of today, from the server. Payments are test payments until the payment provider is chosen.'
              : realMoney && viewOf('#' + h) === 'payments'
              ? 'Real payments and refunds of the last 30 days, read only. They are test payments until the payment provider is chosen, so no real money moves.'
              : 'Sample data: this page is not connected yet. Nothing here is real and nothing you do here is saved.';
        n.style.cssText = 'margin:0 0 16px;padding:10px 14px;border-radius:12px;background:#fff6e0;color:#5a4300;font-weight:600;box-shadow:0 1px 3px rgba(16,24,40,.08)';
        m.prepend(n);
      }
    }
    return out;
  };

  /* ---------- already signed in and checked: go straight in ---------- */
  call('GET', '/api/v1/admin/next')
    .then((n) => (n.step === 'open' ? open() : n.step === 'confirm-device' ? go('device') : null))
    .catch(() => null);
})();
