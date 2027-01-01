// Walking routes on the Baku stand-in map (ADR 0029), worked out in the browser. The walking network of central Baku
// (streets, pavements, footpaths, steps and underpasses from OpenStreetMap, ODbL) is loaded once, only when a visitor
// asks for directions, so the visitor's position never leaves the device. Coordinates are map metres, as the places.
(() => {
  let net = null;
  let loading = null;
  const SPEED = 80 / 60; // metres a second, an easy walking pace

  function build(j) {
    const v = j.v;
    const E = [];
    const flat = j.e;
    for (let i = 0; i < flat.length; ) {
      const a = flat[i], b = flat[i + 1], cost = flat[i + 2], name = flat[i + 3], n = flat[i + 4];
      const pts = [[v[2 * a], v[2 * a + 1]]];
      for (let k = 0; k < n; k++) pts.push([flat[i + 5 + 2 * k], flat[i + 6 + 2 * k]]);
      pts.push([v[2 * b], v[2 * b + 1]]);
      let len = 0;
      for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      E.push({ a, b, pts, len: Math.max(len, 0.01), f: Math.max(1, cost / Math.max(len, 0.01)), name: j.n[name] || '' });
      i += 5 + 2 * n;
    }
    const nv = v.length / 2;
    const adj = Array.from({ length: nv }, () => []);
    E.forEach((e, k) => {
      adj[e.a].push(k);
      adj[e.b].push(k);
    });
    // A grid of 100 m cells, each with the ways that pass through it, to find the nearest way quickly.
    const C = 100;
    const grid = new Map();
    E.forEach((e, k) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of e.pts) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
      for (let gx = Math.floor(x0 / C); gx <= Math.floor(x1 / C); gx++)
        for (let gy = Math.floor(y0 / C); gy <= Math.floor(y1 / C); gy++) {
          const key = gx * 100000 + gy;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(k);
        }
    });
    return { v, E, adj, grid, C };
  }

  function load() {
    if (net) return Promise.resolve(net);
    if (!loading)
      loading = fetch('/assets/map/walk.json')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('no network'))))
        .then((j) => (net = build(j)))
        .catch((e) => {
          loading = null;
          throw e;
        });
    return loading;
  }

  /** The nearest point on a way, within max metres: the way, how far along it, and how far away. */
  function snap(x, y, max = 350) {
    const { E, grid, C } = net;
    let best = null;
    const r = Math.ceil(max / C);
    const gx0 = Math.floor(x / C), gy0 = Math.floor(y / C);
    const seen = new Set();
    for (let gx = gx0 - r; gx <= gx0 + r; gx++)
      for (let gy = gy0 - r; gy <= gy0 + r; gy++) {
        const l = grid.get(gx * 100000 + gy);
        if (!l) continue;
        for (const k of l) {
          if (seen.has(k)) continue;
          seen.add(k);
          const p = E[k].pts;
          let along = 0;
          for (let s = 1; s < p.length; s++) {
            const [ax, ay] = p[s - 1], [bx, by] = p[s];
            const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (L * L)));
            const qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(x - qx, y - qy);
            if (d <= max && (!best || d < best.d)) best = { k, s, d, at: [qx, qy], along: along + t * L };
            along += L;
          }
        }
      }
    return best;
  }

  // The part of a way from one distance along it to another, in that direction.
  function part(e, from, to) {
    const p = e.pts;
    const out = [];
    const at = (m) => {
      let acc = 0;
      for (let s = 1; s < p.length; s++) {
        const L = Math.hypot(p[s][0] - p[s - 1][0], p[s][1] - p[s - 1][1]);
        if (acc + L >= m || s === p.length - 1) {
          const t = L ? Math.max(0, Math.min(1, (m - acc) / L)) : 0;
          return [[p[s - 1][0] + t * (p[s][0] - p[s - 1][0]), p[s - 1][1] + t * (p[s][1] - p[s - 1][1])], s];
        }
        acc += L;
      }
      return [p[p.length - 1], p.length - 1];
    };
    const [a, sa] = at(from), [b, sb] = at(to);
    out.push(a);
    if (from <= to) for (let s = sa; s < sb; s++) out.push(p[s]);
    else for (let s = sa - 1; s >= sb; s--) out.push(p[s]);
    out.push(b);
    return out;
  }

  // A small binary heap for the search.
  function heap() {
    const h = [];
    return {
      get size() {
        return h.length;
      },
      push(x, k) {
        h.push([k, x]);
        let i = h.length - 1;
        while (i) {
          const j = (i - 1) >> 1;
          if (h[j][0] <= h[i][0]) break;
          [h[i], h[j]] = [h[j], h[i]];
          i = j;
        }
      },
      pop() {
        const top = h[0];
        const last = h.pop();
        if (h.length) {
          h[0] = last;
          let i = 0;
          for (;;) {
            const l = 2 * i + 1, r = l + 1;
            let m = i;
            if (l < h.length && h[l][0] < h[m][0]) m = l;
            if (r < h.length && h[r][0] < h[m][0]) m = r;
            if (m === i) break;
            [h[i], h[m]] = [h[m], h[i]];
            i = m;
          }
        }
        return top[1];
      },
    };
  }

  const bearing = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const lenOf = (p) => p.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  // The direction leaving or reaching a piece of line, over its first or last 15 metres.
  function dirAt(p, end) {
    const q = end ? [...p].reverse() : p;
    let i = 1;
    while (i < q.length - 1 && Math.hypot(q[i][0] - q[0][0], q[i][1] - q[0][1]) < 15) i++;
    const b = bearing(q[0], q[i]);
    return end ? b + Math.PI : b;
  }
  function turn(inB, outB) {
    let d = ((outB - inB) * 180) / Math.PI;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    // Map y grows downwards, so a positive angle is a right turn.
    const a = Math.abs(d), side = d > 0 ? 'right' : 'left';
    if (a < 25) return ['Go straight', 'straight'];
    if (a < 60) return [`Keep ${side}`, `slight ${side}`];
    if (a < 150) return [`Turn ${side}`, side];
    return [`Turn sharp ${side}`, `sharp ${side}`];
  }

  /**
   * The walking way between two map points: { m: metres, s: seconds, p: points, st: steps } as the fixed walks, or
   * null when either point is too far from any way on this map.
   */
  function route(ax, ay, bx, by) {
    if (!net) return null;
    const { E, adj, v } = net;
    const A = snap(ax, ay), B = snap(bx, by);
    if (!A || !B) return null;
    const ea = E[A.k], eb = E[B.k];
    // Same way: straight along it.
    let pieces;
    if (A.k === B.k) pieces = [{ p: part(ea, A.along, B.along), name: ea.name }];
    else {
      const S = -1, T = -2;
      const dist = new Map(), prev = new Map();
      const H = heap();
      const hx = (n) => Math.hypot(v[2 * n] - B.at[0], v[2 * n + 1] - B.at[1]);
      const start = [
        [ea.a, A.along * ea.f],
        [ea.b, (ea.len - A.along) * ea.f],
      ];
      for (const [n, c] of start)
        if (!dist.has(n) || c < dist.get(n)) {
          dist.set(n, c);
          prev.set(n, [S, A.k]);
          H.push(n, c + hx(n));
        }
      const endCost = new Map([
        [eb.a, B.along * eb.f],
        [eb.b, (eb.len - B.along) * eb.f],
      ]);
      let best = Infinity, bestEnd = null;
      const done = new Set();
      while (H.size) {
        const n = H.pop();
        if (done.has(n)) continue;
        done.add(n);
        const dn = dist.get(n);
        if (dn + hx(n) >= best) break;
        if (endCost.has(n) && dn + endCost.get(n) < best) (best = dn + endCost.get(n)), (bestEnd = n);
        for (const k of adj[n]) {
          const e = E[k], m = e.a === n ? e.b : e.a, c = dn + e.len * e.f;
          if (!dist.has(m) || c < dist.get(m)) {
            dist.set(m, c);
            prev.set(m, [n, k]);
            H.push(m, c + hx(m));
          }
        }
      }
      if (bestEnd === null) return null;
      // Back from the end: the ways in order.
      const chain = [];
      let n = bestEnd;
      while (n !== S) {
        const [pn, k] = prev.get(n);
        chain.push([pn, k, n]);
        n = pn;
      }
      chain.reverse();
      pieces = [];
      const first = chain[0];
      pieces.push({ p: part(ea, A.along, first[2] === ea.a ? 0 : ea.len), name: ea.name });
      for (const [from, k, to] of chain.slice(1)) {
        const e = E[k];
        pieces.push({ p: e.a === from ? e.pts : [...e.pts].reverse(), name: e.name });
      }
      pieces.push({ p: part(eb, bestEnd === eb.a ? 0 : eb.len, B.along), name: eb.name });
    }
    // One line, from the visitor's spot to the place, with the short walk on and off the ways.
    const p = [[ax, ay]];
    for (const x of pieces) for (const q of x.p) if (!p.length || Math.hypot(q[0] - p[p.length - 1][0], q[1] - p[p.length - 1][1]) > 0.5) p.push(q);
    p.push([bx, by]);
    const m = Math.round(lenOf(p));
    // Steps: join pieces of the same street, then name the turn between streets.
    const legs = [];
    for (const x of pieces) {
      const L = lenOf(x.p);
      if (L < 0.5) continue;
      const last = legs[legs.length - 1];
      if (last && (last.name === x.name || (!x.name && L < 25) || (!last.name && last.len < 25 && x.name))) {
        if (!last.name && x.name) last.name = x.name;
        last.p = last.p.concat(x.p.slice(1));
        last.len += L;
      } else legs.push({ name: x.name, p: x.p.slice(), len: L });
    }
    const st = [];
    legs.forEach((g, i) => {
      if (i === 0) st.push({ t: g.name ? `Start along ${g.name}` : 'Start walking', d: Math.round(g.len), m: 'depart' });
      else {
        const [t, mod] = turn(dirAt(legs[i - 1].p, true), dirAt(g.p, false));
        if (mod === 'straight' && (!g.name || st[st.length - 1].t.endsWith(g.name))) st[st.length - 1].d += Math.round(g.len);
        else st.push({ t: g.name ? `${mod === 'straight' ? 'Go straight' : t} onto ${g.name}` : t, d: Math.round(g.len), m: mod });
      }
    });
    st.push({ t: 'You have arrived', d: 0, m: 'arrive' });
    return { m, s: Math.round(m / SPEED), p, st, street: true };
  }

  window.R2R_WALK = { load, route, ready: () => !!net };
})();
