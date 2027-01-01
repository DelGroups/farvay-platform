// The Baku map (ADR 0029). The page already holds every place, its facts and its walk as text; this script adds the
// map: pins, layers, choosing a place by its address (#place-<id>), and the walk drawn as a line. Only when the visitor
// presses Directions does it ask the browser, once, where they are (Del, 2027-01-01), and shows the way from there; the
// position stays in the browser and is never sent to Ride2Room. It never follows the visitor or navigates live. Refused,
// unknown or outside Baku: the way from Fountains Square, as before. With a Google Maps browser key the map is Google's,
// with Google's walking line; without it the map is the OpenStreetMap stand-in with the OSRM walk, and from a visitor's
// own spot a street-by-street walk worked out in the browser on OpenStreetMap's walking ways (walk.js; Del, 2027-01-01). The visitor can also search
// a start in the "Start from" box (Del, 2027-01-01): a place on the map, or, with Google, any address Google finds.
(() => {
  const D = window.BAKU_MAP;
  if (!D) return;
  const O = 1800;
  const ZOOMS = [0.2, 0.3, 0.5, 0.8, 1.3];
  const FROM = { me: 'Fountains Square' };
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const mapEl = $('#map');
  const stage = $('.stage');
  const world = $('.world');
  const near = $('.near');
  const pinsEl = $('.pins');
  const startEl = $('.start');
  const lineEl = $('.line');
  const caseEl = $('.case');
  const home = $('.home');
  const chips = $('.chips');
  const byId = Object.fromEntries(D.places.map((p) => [p.id, p]));
  const layers = { sight: true, eat: true, move: true, need: false, shop: false };
  const st = { sel: null, dir: false, cx: 0, cy: 0, S: 0.5, me: null, origin: null, asked: 0, wait: false };
  let google = null;

  const phone = () => matchMedia('(max-width:899px)').matches;
  const homeView = () => (phone() ? { cx: O - 330, cy: O + 170, S: 0.26 } : { cx: O - 250, cy: O + 190, S: 0.5 });
  const routeOf = (id, from) => D.routes[from === 'me' ? id : `${from}>${id}`];
  const size = () => ({ w: mapEl.clientWidth, h: mapEl.clientHeight });
  // Map metres from real coordinates: the same projection the stand-in map and the places were drawn with.
  const geo = (() => {
    const LON = 49.8385, LAT = 40.3675, r = Math.PI / 180, R = Math.cos(LAT * r) * 40075016.686;
    const my = (l) => Math.asinh(Math.tan(l * r));
    return { x: (lon) => ((lon - LON) * R) / 360, y: (lat) => (-(my(lat) - my(LAT)) * R) / (2 * Math.PI) };
  })();
  // The walking network (walk.js) is loaded only when someone asks for directions.
  const WALK = window.R2R_WALK;
  const walkReady = () => !!(WALK && WALK.ready());
  const loadWalk = () => (WALK ? WALK.load().then(() => true, () => false) : Promise.resolve(false));
  const own = new Map();
  const streetWay = (o, p) => {
    const key = `${o.at[0].toFixed(5)},${o.at[1].toFixed(5)}>${p.id}`;
    if (!own.has(key)) own.set(key, WALK.route(geo.x(o.at[1]), geo.y(o.at[0]), p.x, p.y));
    return own.get(key);
  };
  const metresBetween = (a, b) => {
    const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  };
  const BAKU_KM = 25; // farther than this from the old city: not in Baku now
  // Where the way starts: the visitor ('You'), a place they searched, or Fountains Square when neither is known.
  // A start with a walk worked out in advance (Fountains Square, Icherisheher metro) uses that walk and its steps;
  // any other start gets a street-by-street walk from walk.js (a straight dashed line only if that cannot load).
  const FOUNTAINS = { label: FROM.me, at: D.meAt, walk: 'me' };
  const originOf = () => st.origin || (st.me ? { label: 'You', at: st.me, walk: null } : FOUNTAINS);
  const walkFor = (o, id) => (o.walk ? routeOf(id, o.walk) : null);
  const myWay = (id) => {
    const p = byId[id];
    const o = originOf();
    if (walkFor(o, id) || !o.at || !p || !p.lat) return null;
    // A street-by-street walk on OpenStreetMap's walking network; a straight line only if that could not load.
    if (walkReady()) return streetWay(o, p);
    return { mine: true, p: [[geo.x(o.at[1]), geo.y(o.at[0])], [p.x, p.y]] };
  };
  const wayNow = (id) => (st.dir && !st.wait ? myWay(id) || walkFor(originOf(), id) || routeOf(id, 'me') : null);
  const STARTS = [FOUNTAINS, ...D.places.filter((p) => p.lat).map((p) => ({ label: p.id === 'metro1' ? 'Icherisheher metro' : p.n, at: [p.lat, p.lon], walk: p.id === 'metro1' ? 'metro1' : null, id: p.id }))];
  const scr = (x, y) => {
    const { w, h } = size();
    return [w / 2 + (x + O - st.cx) * st.S, h / 2 + (y + O - st.cy) * st.S];
  };
  const svg = (d, n) =>
    `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  // Pins are buttons that open the place's own address, so the back button and shared links work.
  const pins = D.places.map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pin';
    b.dataset.id = p.id;
    b.setAttribute('aria-label', `${p.n}, ${p.sub}`);
    b.innerHTML = `<span class="dot"></span><span class="lab">${p.n.replace(/[&<>]/g, '')}</span>`;
    b.addEventListener('click', (e) => {
      if (moved) return e.preventDefault();
      location.hash = `place-${p.id}`;
    });
    pinsEl.append(b);
    return [p, b];
  });

  function paintPin(p, b) {
    const on = st.sel === p.id;
    const show = st.sel ? on || (p.g === 'sight' && layers.sight) : layers[p.g];
    b.hidden = !show;
    if (!show) return;
    const sz = on ? 40 : p.g === 'sight' ? 32 : p.g === 'need' ? 22 : 26;
    const dark = p.ic === 'metro';
    const dot = b.firstChild;
    dot.style.cssText = `width:${sz}px;height:${sz}px;background:${on ? '#F5AB1E' : dark ? '#0B1B3F' : '#fff'};color:${
      on ? '#0B1B3F' : dark ? '#fff' : p.g === 'need' || p.g === 'eat' ? '#4C5A78' : '#0B1B3F'
    }`;
    const want = p.ic === 'wc' ? 'WC' : D.icons[p.ic] || D.icons.info;
    if (dot.dataset.ic !== `${want}${sz}`) {
      dot.dataset.ic = `${want}${sz}`;
      dot.innerHTML = p.ic === 'wc' ? '<b style="font:700 9px/1 var(--font)">WC</b>' : svg(want, Math.round(sz * 0.58));
    }
    const [x, y] = scr(p.x, p.y);
    const { w, h } = size();
    b.style.transform = `translate(${x}px,${y}px)`;
    b.style.zIndex = on ? 5 : p.g === 'sight' ? 3 : 2;
    if (on) b.setAttribute('aria-current', 'location');
    else b.removeAttribute('aria-current');
    const lab = b.lastChild;
    lab.style.top = p.up ? `${-14 - (sz - 32) / 2 - 8}px` : `${36 + (sz - 32) / 2}px`;
    lab.hidden = !(on || (st.S >= p.lb && x > 60 && x < w - 60 && y > 20 && y < h - 50));
  }

  function paint() {
    if (google) return paintGoogle();
    world.style.transform = `translate(${size().w / 2 - st.cx * st.S}px,${size().h / 2 - st.cy * st.S}px) scale(${st.S})`;
    near.style.opacity = st.S >= 0.8 ? 1 : 0;
    pins.forEach(([p, b]) => paintPin(p, b));
    // The way is drawn only after the visitor presses Directions (Del, 2027-01-01): a place alone shows just its pin.
    const r = st.sel && wayNow(st.sel);
    const d = r ? 'M' + r.p.map(([x, y]) => `${x + O} ${y + O}`).join('L') : '';
    for (const [el, wd] of [[caseEl, 10], [lineEl, 6]]) {
      el.setAttribute('d', d);
      el.setAttribute('stroke-width', String(wd / st.S));
      el.setAttribute('stroke-dasharray', r && r.mine ? `${(wd === 6 ? 14 : 18) / st.S} ${(wd === 6 ? 10 : 6) / st.S}` : '');
    }
    startEl.hidden = !r;
    if (r) {
      const [x, y] = scr(r.p[0][0], r.p[0][1]);
      startEl.style.transform = `translate(${x}px,${y}px)`;
      startEl.lastChild.textContent = originOf().label;
      startEl.lastChild.hidden = !!originOf().id; // a place as the start already shows its own name
    }
  }

  function fit(r) {
    const { w, h } = size();
    const xs = r.p.map((q) => q[0]);
    const ys = r.p.map((q) => q[1]);
    const a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), e = Math.max(...ys);
    st.S = Math.max(ZOOMS[0], Math.min(0.9, (w - 150) / Math.max(b - a, 1), (h - 150) / Math.max(e - c, 1)));
    st.cx = (a + b) / 2 + O;
    st.cy = (c + e) / 2 + O;
  }

  // The address decides what shows: #place-<id> opens that place, anything else shows the list.
  function route() {
    const id = (location.hash.match(/^#place-([\w-]+)/) || [])[1];
    const p = id && byId[id];
    st.sel = p ? p.id : null;
    home.classList.toggle('off', !!p);
    $$('details.dir').forEach((d) => {
      if (d.closest('.place')?.dataset.id !== (p && p.id)) d.open = false;
    });
    if (!p || !st.dir) st.wait = false;
    $$('.place').forEach((a) => a.classList.toggle('on', a.dataset.id === st.sel));
    if (p) {
      const art = $(`#place-${p.id}`);
      const dir = art && $('details.dir', art);
      st.dir = !!(dir && dir.open);
      const r = wayNow(p.id);
      if (r) fit(r);
      else Object.assign(st, { cx: p.x + O, cy: p.y + O, S: 0.6 });
      $('#panel').scrollTop = 0;
      if (document.activeElement?.closest?.('.pin, .row')) $('h2', art)?.focus({ preventScroll: true });
    } else {
      Object.assign(st, homeView());
    }
    paint();
  }

  // What the open Directions says: the visitor's own way, or the way from Fountains Square and why.
  function showWay(note) {
    const art = st.sel && $(`#place-${st.sel}`);
    if (!art) return;
    const mine = myWay(st.sel);
    const o = originOf();
    const walk = walkFor(o, st.sel) ? o.walk : 'me';
    $$('[data-way]', art).forEach((w) => w.classList.toggle('on', !mine && !st.wait && w.dataset.way === walk));
    const box = $('.startbox input', art);
    if (box && document.activeElement !== box) box.value = st.wait ? '' : o.label === 'You' ? 'Where you are' : o.label;
    const here = $('.here', art);
    if (!here) return;
    const p = byId[st.sel];
    const from = o.label === 'You' ? 'where you are' : o.label.replace(/[&<>"]/g, '');
    if (mine && mine.street) {
      const min = Math.max(1, Math.round(mine.s / 60));
      const dist = mine.m >= 1000 ? `${(mine.m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(mine.m / 10) * 10)} m`;
      const far = (d) => (d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(d / 10) * 10)} m`);
      here.innerHTML =
        `<span class="pill">${min} min walk · ${dist}</span> <span class="muted">from ${from}</span>` +
        `<ol class="steps mine">${mine.st.map((x) => `<li><span>${x.t.replace(/[&<>"]/g, '')}</span>${x.d ? `<span class="muted">${far(x.d)}</span>` : ''}</li>`).join('')}</ol>` +
        (google ? '' : '<span class="muted small">Walking way from OpenStreetMap. Take care crossing roads; use the underpasses where the line goes under a road.</span>');
    } else if (mine) {
      const m = metresBetween(o.at, [p.lat, p.lon]);
      const walk = Math.max(1, Math.round((m * 1.3) / 80)); // streets are longer than the straight line; 80 m a minute
      const dist = m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;
      here.innerHTML = `<span class="pill">About ${walk} min walk</span> <span class="muted">from ${from}, ${dist} in a straight line</span>`
        + (google ? '' : '<span class="muted small">The dashed line points the way; follow the streets towards the pin.</span>');
    } else here.textContent = note || '';
    here.hidden = !here.textContent;
  }
  const NOTE = {
    wait: 'Finding where you are…',
    no: 'We could not see where you are, so this is the way from Fountains Square, in the city centre.',
    far: 'You are not in Baku right now, so this is the way from Fountains Square, in the city centre.',
    out: 'You are outside the part of Baku this map shows, so this is the way from Fountains Square, in the city centre.',
  };
  // Asked once per press of Directions, never followed: the browser gives one position and forgets it here.
  function findMe(d) {
    const n = ++st.asked;
    st.origin = null;
    const done = (note) => {
      if (n !== st.asked || !d.open || d.closest('.place')?.dataset.id !== st.sel) return;
      st.wait = false;
      showWay(note);
      const r = wayNow(st.sel);
      if (r) fit(r);
      if (google) google.key = '';
      paint();
    };
    st.wait = true;
    if (!navigator.geolocation) return (st.wait = false), done(NOTE.no);
    const net = loadWalk();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const at = [pos.coords.latitude, pos.coords.longitude];
        net.then(() => {
          st.me = metresBetween(at, D.meAt) > BAKU_KM * 1000 ? null : at;
          // In Baku but off this map, or on no walking way it knows: the way from Fountains Square.
          if (st.me && walkReady() && st.sel && !streetWay({ at }, byId[st.sel])) return (st.me = null), done(NOTE.out);
          done(st.me ? '' : NOTE.far);
        });
      },
      () => {
        st.me = null;
        done(NOTE.no);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  $$('.place h2').forEach((h) => h.setAttribute('tabindex', '-1'));
  // Directions: open shows the way on foot and draws it; closed goes back to the place alone.
  $$('details.dir').forEach((d) =>
    d.addEventListener('toggle', () => {
      if (d.closest('.place')?.dataset.id !== st.sel) return;
      st.dir = d.open;
      const p = byId[st.sel];
      if (st.dir) {
        st.me = null; // until the browser answers, the place alone
        st.wait = true;
        showWay(NOTE.wait);
        findMe(d);
        Object.assign(st, { cx: p.x + O, cy: p.y + O, S: 0.6 });
      } else {
        st.asked++;
        st.wait = false;
        Object.assign(st, { cx: p.x + O, cy: p.y + O, S: 0.6 });
      }
      paint();
    }),
  );
  // "Start from": pick a place from the list (or, with Google, an address), or go back to where you are.
  function useStart(o) {
    const n = ++st.asked; // a position still on its way no longer counts
    if (o && !o.walk && !walkReady() && WALK) {
      st.wait = true;
      showWay(NOTE.wait.replace('where you are', 'the way'));
      return loadWalk().then(() => n === st.asked && ((st.asked = n - 1), useStart(o)));
    }
    st.wait = false;
    st.origin = o;
    showWay(o ? '' : NOTE.no);
    const r = wayNow(st.sel);
    if (r) fit(r);
    paint();
  }
  // The start box works like a map search: type, see matching places, pick one (arrows and Enter work too).
  const norm = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const subOf = (o) => (o.id ? byId[o.id].sub : 'City centre');
  $$('.startbox').forEach((f) => {
    f.hidden = false;
    const input = $('input', f);
    const list = $('.sug', f);
    let hits = [];
    let at = -1;
    const close = () => {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      at = -1;
    };
    const show = () => {
      const v = norm(input.value);
      // Names first (start of the name, then a word in it), then places whose description matches.
      const score = (o) => {
        const n = norm(o.label);
        if (n.startsWith(v)) return 0;
        if (n.split(' ').some((w, i, ws) => ws.slice(i).join(' ').startsWith(v))) return 1;
        return norm(subOf(o)).split(' ').some((w, i, ws) => ws.slice(i).join(' ').startsWith(v)) ? 2 : 9;
      };
      hits = v ? STARTS.filter((o) => o.id !== st.sel).map((o) => [score(o), o]).filter(([k]) => k < 9).sort((a, b) => a[0] - b[0]).map(([, o]) => o).slice(0, 6) : [];
      list.innerHTML = hits.length
        ? hits.map((o, i) => `<li role="option" id="${list.id}-${i}" aria-selected="${i === at}" data-i="${i}">${o.label.replace(/[&<>"]/g, '')}<span>${subOf(o).replace(/[&<>"]/g, '')}</span></li>`).join('')
        : v ? '<li role="option" aria-disabled="true" aria-selected="false">No place by that name on this map</li>' : '';
      list.hidden = !list.innerHTML;
      input.setAttribute('aria-expanded', String(!list.hidden));
      if (at >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${at}`);
      else input.removeAttribute('aria-activedescendant');
    };
    const pick = (o) => {
      close();
      input.value = o.label;
      useStart(o);
    };
    f.addEventListener('submit', (e) => e.preventDefault());
    input.addEventListener('input', () => {
      if (input.dataset.google === '1') return; // Google's own search shows its own list
      at = -1;
      show();
    });
    input.addEventListener('keydown', (e) => {
      if (input.dataset.google === '1') return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!hits.length) return show();
        at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
        show();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (hits.length) pick(hits[Math.max(0, at)]);
      } else if (e.key === 'Escape') close();
    });
    list.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the focus in the box
    list.addEventListener('click', (e) => {
      const li = e.target.closest('[data-i]');
      if (li) pick(hits[Number(li.dataset.i)]);
    });
    input.addEventListener('blur', () => setTimeout(close, 100));
    $('[data-me]', f).addEventListener('click', () => {
      close();
      input.value = '';
      const d = f.closest('details');
      st.me = null;
      showWay(NOTE.wait);
      findMe(d);
      paint();
    });
  });

  $$('.back').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      history.pushState(null, '', location.pathname);
      route();
    }),
  );

  // Layers: the chips switch groups on the map and in the list.
  chips.hidden = false;
  function paintLayers() {
    $$('[data-layer]', chips).forEach((b) => b.setAttribute('aria-pressed', String(!!layers[b.dataset.layer])));
    $$('.list li').forEach((li) => (li.hidden = !layers[li.dataset.g]));
    paint();
  }
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('[data-layer]');
    if (!b) return;
    layers[b.dataset.layer] = !layers[b.dataset.layer];
    paintLayers();
  });

  // Moving the stand-in map: drag, wheel and the zoom buttons.
  let drag = null;
  let moved = false;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, cx: st.cx, cy: st.cy };
    moved = false;
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    stage.classList.add('drag');
    st.cx = drag.cx - dx / st.S;
    st.cy = drag.cy - dy / st.S;
    paint();
  });
  addEventListener('pointerup', () => {
    drag = null;
    stage.classList.remove('drag');
    setTimeout(() => (moved = false));
  });
  const zoomTo = (S) => {
    st.S = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], S));
    paint();
  };
  const step = (dir) => {
    const i = ZOOMS.findIndex((z) => z >= st.S - 1e-3);
    const at = i < 0 ? ZOOMS.length - 1 : i;
    zoomTo(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS[at] > st.S + 1e-3 && dir < 0 ? at - 1 : at + dir))]);
  };
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => (google ? google.map.setZoom(google.map.getZoom() + Number(b.dataset.zoom)) : step(Number(b.dataset.zoom)))));
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoomTo(st.S * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    },
    { passive: false },
  );
  stage.addEventListener('dragstart', (e) => e.preventDefault());
  addEventListener('resize', paint);
  addEventListener('hashchange', route);
  addEventListener('popstate', route);

  // Google Maps, only when the key is set. Places sit at their real coordinates; the walk is Google's own line.
  function startGoogle() {
    window.__r2rMap = () => {
      const g = window.google.maps;
      const box = document.createElement('div');
      box.id = 'gmap';
      mapEl.prepend(box);
      stage.hidden = true;
      $('.credit').hidden = true;
      $('.zoom').hidden = true;
      // The line is Google's; the written steps are from OpenStreetMap, so say so under them.
      $$('.steps').forEach((ol) => ol.insertAdjacentHTML('afterend', '<p class="muted" style="font-size:13px">Written steps from OpenStreetMap; the line on the map is Google\'s walking route and may differ a little.</p>'));
      const map = new g.Map(box, { center: { lat: D.meAt[0], lng: D.meAt[1] }, zoom: 15, clickableIcons: false, streetViewControl: false, mapTypeControl: false });
      const marks = D.places
        .filter((p) => p.lat)
        .map((p) => {
          const m = new g.Marker({ map, position: { lat: p.lat, lng: p.lon }, title: p.n });
          m.addListener('click', () => (location.hash = `place-${p.id}`));
          return [p, m];
        });
      const dir = new g.DirectionsRenderer({ map, suppressMarkers: false, preserveViewport: false, polylineOptions: { strokeColor: '#F5AB1E', strokeWeight: 6 } });
      const svc = new g.DirectionsService();
      google = { map, marks, dir, svc, g, key: '' };
      // With Google, the start box also finds any address in Baku, and the page says Google gets the start.
      $$('.later').forEach((el) => (el.textContent += ' With this map, your browser sends the start to Google Maps to draw the way.'));
      if (g.places) {
        const bounds = new g.LatLngBounds({ lat: 40.3, lng: 49.7 }, { lat: 40.5, lng: 50.0 });
        $$('.startbox input').forEach((input) => {
          let ac;
          try {
            ac = new g.places.Autocomplete(input, { bounds, strictBounds: true, fields: ['geometry', 'name'] });
          } catch {
            return; // Google's search not available on this key: our own place list stays
          }
          input.dataset.google = '1';
          ac.addListener('place_changed', () => {
            const pl = ac.getPlace();
            const loc = pl && pl.geometry && pl.geometry.location;
            if (loc) useStart({ label: pl.name || 'Your start', at: [loc.lat(), loc.lng()], walk: null });
          });
        });
      }
      route();
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(D.googleKey)}&libraries=places&callback=__r2rMap&loading=async`;
    s.async = true;
    document.head.append(s);
  }
  function paintGoogle() {
    const { map, marks, dir, svc, g } = google;
    marks.forEach(([p, m]) => m.setVisible(st.sel ? st.sel === p.id || (p.g === 'sight' && layers.sight) : !!layers[p.g]));
    const p = st.sel && byId[st.sel];
    const key = p && st.dir && !st.wait ? `${originOf().at.join(',')}>${p.id}` : p ? `place>${p.id}` : '';
    if (key === google.key) return;
    google.key = key;
    if (!p || !p.lat || !st.dir || st.wait) {
      dir.set('directions', null);
      if (!p) map.setCenter({ lat: D.meAt[0], lng: D.meAt[1] });
      else if (p.lat) map.panTo({ lat: p.lat, lng: p.lon });
      return;
    }
    const start = { lat: originOf().at[0], lng: originOf().at[1] };
    svc.route({ origin: start, destination: { lat: p.lat, lng: p.lon }, travelMode: g.TravelMode.WALKING }, (res, ok) => {
      if (ok === 'OK' && google.key === key) dir.setDirections(res);
    });
  }

  paintLayers();
  route();
  if (D.googleKey) startGoogle();
})();
