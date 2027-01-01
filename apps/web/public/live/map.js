// The Baku map (ADR 0029). The page already holds every place, its facts and its walk as text; this script adds the
// map: pins, layers, choosing a place by its address (#place-<id>), and the walk drawn as a line. It never asks where
// the visitor is and never navigates live. With a Google Maps browser key the map is Google's, with Google's walking
// line; without it the map is the OpenStreetMap stand-in with the OSRM walk. Google lines are never drawn on the stand-in.
(() => {
  const D = window.BAKU_MAP;
  if (!D) return;
  const O = 1800;
  const ZOOMS = [0.2, 0.3, 0.5, 0.8, 1.3];
  const FROM = { me: 'Fountains Square', metro1: 'Icherisheher metro' };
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
  const st = { sel: null, from: 'me', dir: false, cx: 0, cy: 0, S: 0.5 };
  let google = null;

  const phone = () => matchMedia('(max-width:899px)').matches;
  const homeView = () => (phone() ? { cx: O - 330, cy: O + 170, S: 0.26 } : { cx: O - 250, cy: O + 190, S: 0.5 });
  const routeOf = (id, from) => D.routes[from === 'me' ? id : `${from}>${id}`];
  const size = () => ({ w: mapEl.clientWidth, h: mapEl.clientHeight });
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
    const r = st.sel && st.dir && routeOf(st.sel, st.from);
    const d = r ? 'M' + r.p.map(([x, y]) => `${x + O} ${y + O}`).join('L') : '';
    for (const [el, wd] of [[caseEl, 10], [lineEl, 6]]) {
      el.setAttribute('d', d);
      el.setAttribute('stroke-width', String(wd / st.S));
    }
    startEl.hidden = !r;
    if (r) {
      const [x, y] = scr(r.p[0][0], r.p[0][1]);
      startEl.style.transform = `translate(${x}px,${y}px)`;
      startEl.lastChild.textContent = FROM[st.from];
    }
  }

  function fit(r) {
    const { w, h } = size();
    const xs = r.p.map((q) => q[0]);
    const ys = r.p.map((q) => q[1]);
    const a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), e = Math.max(...ys);
    st.S = Math.min(0.9, (w - 150) / Math.max(b - a, 1), (h - 150) / Math.max(e - c, 1));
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
    $$('.place').forEach((a) => a.classList.toggle('on', a.dataset.id === st.sel));
    if (p) {
      if (!routeOf(p.id, st.from)) st.from = 'me';
      showFrom();
      const art = $(`#place-${p.id}`);
      const dir = art && $('details.dir', art);
      st.dir = !!(dir && dir.open);
      const r = st.dir && routeOf(p.id, st.from);
      if (r) fit(r);
      else Object.assign(st, { cx: p.x + O, cy: p.y + O, S: 0.6 });
      $('#panel').scrollTop = 0;
      if (document.activeElement?.closest?.('.pin, .row')) $('h2', art)?.focus({ preventScroll: true });
    } else {
      Object.assign(st, homeView());
    }
    paint();
  }

  function showFrom() {
    const art = st.sel && $(`#place-${st.sel}`);
    if (!art) return;
    $$('[data-from]', art).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.from === st.from)));
    $$('[data-way]', art).forEach((w) => w.classList.toggle('on', w.dataset.way === st.from));
  }

  $$('.place h2').forEach((h) => h.setAttribute('tabindex', '-1'));
  // Directions: open shows the way on foot and draws it; closed goes back to the place alone.
  $$('details.dir').forEach((d) =>
    d.addEventListener('toggle', () => {
      if (d.closest('.place')?.dataset.id !== st.sel) return;
      st.dir = d.open;
      const p = byId[st.sel];
      const r = st.dir && routeOf(st.sel, st.from);
      if (r) fit(r);
      else Object.assign(st, { cx: p.x + O, cy: p.y + O, S: 0.6 });
      paint();
    }),
  );
  $$('.from').forEach((g) => {
    g.hidden = false;
    g.addEventListener('click', (e) => {
      const b = e.target.closest('[data-from]');
      if (!b) return;
      st.from = b.dataset.from;
      showFrom();
      fit(routeOf(st.sel, st.from));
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
      route();
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(D.googleKey)}&callback=__r2rMap&loading=async`;
    s.async = true;
    document.head.append(s);
  }
  function paintGoogle() {
    const { map, marks, dir, svc, g } = google;
    marks.forEach(([p, m]) => m.setVisible(st.sel ? st.sel === p.id || (p.g === 'sight' && layers.sight) : !!layers[p.g]));
    const p = st.sel && byId[st.sel];
    const key = p && st.dir ? `${st.from}>${p.id}` : p ? `place>${p.id}` : '';
    if (key === google.key) return;
    google.key = key;
    if (!p || !p.lat || !st.dir) {
      dir.set('directions', null);
      if (!p) map.setCenter({ lat: D.meAt[0], lng: D.meAt[1] });
      else if (p.lat) map.panTo({ lat: p.lat, lng: p.lon });
      return;
    }
    const start = st.from === 'me' ? { lat: D.meAt[0], lng: D.meAt[1] } : { lat: byId.metro1.lat, lng: byId.metro1.lon };
    svc.route({ origin: start, destination: { lat: p.lat, lng: p.lon }, travelMode: g.TravelMode.WALKING }, (res, ok) => {
      if (ok === 'OK' && google.key === key) dir.setDirections(res);
    });
  }

  paintLayers();
  route();
  if (D.googleKey) startGoogle();
})();
