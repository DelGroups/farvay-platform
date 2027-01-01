/* Event ticket pages: list by day, event with dates and seat plan, details with the seats kept for 10 minutes, pay, tickets.
   Plain script, no build step. The data is in data.js (EV_DATA). Everything here is a design: nothing is sent or charged. */
const {EVENTS, HALLS, BAND, KIND} = EV_DATA;
// The sample programme rolls: data.js gives each date as days from today (Baku time, UTC+4), and here they become real dates.
const TODAY = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
EVENTS.forEach(e => e.ses = e.ses.map(([n, t]) => typeof n === 'number' ? [new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10), t] : [n, t]));
const MAX = 6;                       // most tickets in one order (sample rule)
const HOLD_MS = 10 * 60 * 1000;      // how long seats are kept while the buyer types

/* ---------- small helpers ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const D = s => new Date(s + 'T00:00:00Z');
const fmt = (s, o) => D(s).toLocaleString('en-GB', {timeZone: 'UTC', ...o});
const wd = s => fmt(s, {weekday: 'short'}), dm = s => fmt(s, {day: 'numeric', month: 'short'});
const full = s => fmt(s, {weekday: 'long', day: 'numeric', month: 'long'});
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const get = id => EVENTS.find(e => e.id === id);
const kindName = k => (KIND.find(x => x[0] === k) || [])[1];
const ONE = {concert: 'Concert', theatre: 'Theatre', kids: 'For children'};
function rnd(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296 }
const ICON = {
  check: 'M5 12.5 L10 17.5 L19 7', chev: 'M6 9.5 L12 15.5 L18 9.5', left: 'M14.5 6 L8.5 12 L14.5 18', plus: 'M12 5 V19 M5 12 H19', minus: 'M5 12 H19',
  clock: 'M12 3.5 A8.5 8.5 0 1 1 12 20.5 A8.5 8.5 0 1 1 12 3.5 Z M12 7.5 V12 L15 14', pin: 'M12 21 C7.5 15.5 5.5 12.6 5.5 9.8 A6.5 6.5 0 0 1 18.5 9.8 C18.5 12.6 16.5 15.5 12 21 Z M12 7.6 A2.3 2.3 0 1 1 12 12.2 A2.3 2.3 0 1 1 12 7.6 Z',
  spark: 'M12 4 L13.8 10.2 L20 12 L13.8 13.8 L12 20 L10.2 13.8 L4 12 L10.2 10.2 Z'
};
const I = (n, c = '') => `<svg class="fv-icon ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

/* ---------- seats and what is still free (invented, but always the same for one date) ---------- */
const cache = {};
function seats(e, si) {
  const key = e.id + si; if (cache[key]) return cache[key];
  const hall = HALLS[e.hall], out = [], fill = si === 0 && e.id === 'the-nutcracker' ? .86 : .2 + .34 * rnd(e.id + 'fill' + si);
  for (const part of hall.parts) {
    const cols = part.blocks.reduce((a, b) => a + b, 0);
    for (let row = 1; row <= part.rows; row++) {
      let col = 0;
      part.blocks.forEach((n, block) => {
        for (let i = 0; i < n; i++, col++) {
          const band = (hall.bands.find(b => b[0] === part.id && row >= b[1] && row <= b[2] && b[3].includes(block)) || [])[4];
          const taken = rnd(`${e.id}|${si}|${part.id}${row}|${col >> 1}`) < fill + (band === 'P' ? .18 : 0);
          out.push({id: `${part.id}${row}-${col + 1}`, part: part.id, pn: part.name, row, num: col + 1, col, cols, block, band, price: e.price[band], free: !taken});
        }
      });
    }
  }
  return cache[key] = out;
}
function zoneLeft(e, si, z) { return Math.max(0, Math.round(z[4] * (.15 + .7 * rnd(e.id + si + z[0])))) }
function freeCount(e, si) { return e.hall ? seats(e, si).filter(s => s.free).length : e.zones.reduce((a, z) => a + zoneLeft(e, si, z), 0) }
function allCount(e) { return e.hall ? seats(e, 0).length : e.zones.reduce((a, z) => a + z[4], 0) }
const lowest = e => e.hall ? Math.min(...Object.values(e.price)) : Math.min(...e.zones.map(z => z[3]));
const few = (e, si) => freeCount(e, si) / allCount(e) < .2;

/* ---------- state ---------- */
let S = {kind: '', day: '', ev: '', si: 0, seats: [], z: {}, qn: 2, qb: '', zoom: '', band: '', hold: 0, name: '', email: '', phone: '', paid: false, cur: 'AZN', note: ''};
const RATE = {AZN: 1, USD: .588, EUR: .5, GBP: .44, TRY: 25, RUB: 47, AED: 2.16}, num = n => n.toLocaleString('en-US');
const az = n => `<span class="az" data-azn="${n}">${num(n)} AZN${S.cur === 'AZN' ? '' : `<small>about ${num(Math.round(n * RATE[S.cur]))} ${S.cur}</small>`}</span>`;
function chosen() {            // the tickets in the basket, as lines with a price
  const e = get(S.ev); if (!e) return [];
  if (e.hall) { const all = seats(e, S.si); return S.seats.map(id => all.find(s => s.id === id)).filter(Boolean).sort((a, b) => a.part.localeCompare(b.part) * -1 || a.row - b.row || a.num - b.num).map(s => ({id: s.id, line: `${s.pn}, row ${s.row}, seat ${s.num}`, short: `Row ${s.row}, seat ${s.num}`, pn: s.pn, band: BAND[s.band], price: s.price})) }
  return e.zones.flatMap(z => Array.from({length: S.z[z[0]] || 0}, () => ({id: z[0], line: z[1], short: z[1], pn: '', band: '', price: z[3]})));
}
const total = () => chosen().reduce((a, c) => a + c.price, 0);
function seatWords() {         // "Stalls, row 7: seats 11 and 12"
  const e = get(S.ev), c = chosen(); if (!e || !c.length) return '';
  if (!e.hall) return e.zones.filter(z => S.z[z[0]]).map(z => `${S.z[z[0]]} × ${z[1]}`).join(', ');
  const all = seats(e, S.si), g = {};
  S.seats.forEach(id => { const s = all.find(x => x.id === id); if (s) (g[`${s.pn}, row ${s.row}`] ||= []).push(s.num) });
  return Object.entries(g).map(([k, v]) => `${k}: ${v.length > 1 ? 'seats' : 'seat'} ${list(v.sort((a, b) => a - b))}`).join('; ');
}

/* ---------- the list ---------- */
const days = kind => [...new Set(EVENTS.filter(e => !kind || e.k === kind).flatMap(e => e.ses.map(s => s[0])))].sort();
const listHash = (kind, day) => '#events' + (kind || day ? '-' + (kind || 'all') : '') + (day ? '-d' + day.slice(5).replace('-', '') : '');
const R = {
  kinds(kind, day) { return [['', 'Everything'], ...KIND].map(([k, n]) => `<a href="${listHash(k, day && days(k).includes(day) ? day : '')}"${k === kind ? ' aria-current="true"' : ''}>${n}</a>`).join('') },
  dstrip(kind, day) { return `<a href="${listHash(kind, '')}"${day ? '' : ' aria-current="true"'} class="any"><b>Any</b><span>day</span></a>` + days(kind).map(d => `<a href="${listHash(kind, d)}"${d === day ? ' aria-current="true"' : ''} aria-label="${full(d)}"><span>${wd(d)}</span><b>${D(d).getUTCDate()}</b><span>${fmt(d, {month: 'short'})}</span></a>`).join('') },
  agenda(kind, day) {
    const ds = days(kind).filter(d => !day || d === day);
    if (!ds.length) return `<p class="enone">Nothing on that day. <a class="fv-link" href="${listHash(kind, '')}">See every day</a></p>`;
    return ds.map(d => `<section class="day" aria-labelledby="day-${d}"><h2 id="day-${d}"><span>${wd(d)}</span><b>${D(d).getUTCDate()}</b><span>${fmt(d, {month: 'long'})}</span></h2><ul class="evs">` +
      EVENTS.flatMap(e => e.ses.map((s, si) => ({e, s, si}))).filter(x => x.s[0] === d && (!kind || x.e.k === kind)).sort((a, b) => a.s[1].localeCompare(b.s[1])).map(({e, s, si}) => {
        const href = `#event-${e.id}${si ? '-s' + (si + 1) : ''}`;
        return `<li class="ev"><p class="etm"><time datetime="${s[0]}T${s[1]}">${s[1]}</time></p><a class="im" href="${href}" tabindex="-1" aria-hidden="true"><img src="/assets/events/p/${e.pic}-s.webp" width="480" height="360" loading="lazy" alt=""></a>` +
          `<div class="tx"><p class="kd">${ONE[e.k]}</p><h3><a href="${href}">${esc(e.t)}</a></h3><p class="esy">${esc(e.say)}</p><ul class="efc"><li>${esc(e.v)}</li><li>${esc(e.runs.split(',')[0])}</li><li>${esc(e.lang.split('.')[0].split(',')[0])}</li></ul></div>` +
          `<div class="epz">${few(e, si) ? '<span class="fv-badge fv-badge--warning">Few seats left</span>' : ''}<p>from <b>${lowest(e)} AZN</b></p><a class="fv-btn fv-btn--primary fv-btn--sm" href="${href}" aria-label="Choose seats for ${esc(e.t)}, ${full(s[0])} at ${s[1]}">${e.hall ? 'Choose seats' : 'Choose tickets'}</a></div></li>`;
      }).join('') + '</ul></section>').join('');
  }
};
if (typeof module !== 'undefined') module.exports = R;   // the build draws the first list with these

/* ---------- everything below needs a browser ---------- */
if (typeof document !== 'undefined') (() => {
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const small = matchMedia('(max-width:759px)');
  try { Object.assign(S, JSON.parse(sessionStorage.getItem('ride2room.events') || '{}')) } catch {}
  const save = () => { try { sessionStorage.setItem('ride2room.events', JSON.stringify(S)) } catch {} };
  window.evState = () => S;
  const T = (k, v) => $$(`[data-t="${k}"]`).forEach(x => x.innerHTML = v), L = (k, v) => $$(`[data-l="${k}"]`).forEach(x => x.innerHTML = v);
  let tt; function toast(t) { const b = $('#toasts'); b.innerHTML = ''; const x = document.createElement('div'); x.className = 'fv-toast'; x.textContent = t; b.append(x); clearTimeout(tt); tt = setTimeout(() => x.remove(), 4500) }
  const counter = (n, v, min, max, what, by) => `<div class="fv-counter" role="group" aria-labelledby="${by}"><button type="button" data-q="${n}|-1" aria-label="One ${what} less"${v <= min ? ' disabled' : ''}>${I('minus')}</button><output aria-live="polite">${v}</output><button type="button" data-q="${n}|1" aria-label="One ${what} more"${v >= max ? ' disabled' : ''}>${I('plus')}</button></div>`;

  /* ----- event page ----- */
  function eventHTML(e) {
    const ss = e.ses.map((s, i) => `<label><input type="radio" name="ses" value="${i}"${i === S.si ? ' checked' : ''}><span>${wd(s[0])}</span><b>${dm(s[0])}</b><span>${s[1]}</span><small>${few(e, i) ? 'Few left' : 'from ' + lowest(e) + ' AZN'}</small></label>`).join('');
    return `<p class="up"><a class="fv-link" href="${listHash(S.kind, '')}">All events</a></p>
<div class="e1"><div class="e1p"><img src="/assets/events/p/${e.pic}.webp" width="1600" height="1067" alt="${esc(e.alt)}"><span class="ptag">${ONE[e.k]}</span></div>
 <div class="e1t"><h1 class="title" id="h-event" tabindex="-1">${esc(e.t)}</h1><p class="sub">${esc(e.say)}</p>
  <dl class="rules facts"><div><dt>Where</dt><dd><b>${esc(e.v)}</b><br>${esc(e.where)}. <a href="https://www.google.com/maps/search/?api=1&amp;query=${e.geo}" target="_blank" rel="noopener">Open the map</a></dd></div><div><dt>Runs</dt><dd>${esc(e.runs)}</dd></div><div><dt>Language</dt><dd>${esc(e.lang)}</dd></div><div><dt>Age</dt><dd>${esc(e.age)}</dd></div><div><dt>Doors open</dt><dd>${esc(e.doors)}</dd></div></dl></div></div>
${S.note ? `<p class="fv-banner fv-banner--warning note" role="status">${I('clock')}<span><b>The 10 minutes ran out</b>Your seats went back on sale and no money was taken. You can choose again.</span></p>` : ''}
<form id="fseat" novalidate toolname="choose_event_seats" tooldescription="Choose the date and the seats or tickets for this event, at most ${MAX}. Goes on to the details page and keeps the seats for 10 minutes. Nothing is paid here.">
 <fieldset class="step"><legend class="h3"><i>1</i>Which date?</legend><div class="sess">${ss}</div></fieldset>
 <fieldset class="step"><legend class="h3"><i>2</i>${e.hall ? 'Which seats?' : 'How many tickets?'}</legend><div data-l="choose"></div></fieldset>
 <p class="fv-error msg" id="e-seat" role="alert" hidden></p>
</form>
<section class="s18 gtk" aria-labelledby="t-gtk"><h2 class="h2" id="t-gtk">Good to know</h2>
 <dl class="rules"><div><dt>Cancelling</dt><dd>${esc(e.cancel)}</dd></div><div><dt>If it is called off</dt><dd>You get all of your money back.</dd></div>${e.more ? `<div><dt>${e.hall ? 'Children' : 'Weather'}</dt><dd>${esc(e.more)}</dd></div>` : ''}<div><dt>Getting there</dt><dd>Ask for a ride to the door and one home after the show. <a href="https://ride2room.com/baku/transfers">See ride prices</a></dd></div><div><dt>Price</dt><dd>The price you see is the full price for one ticket, with all taxes.</dd></div></dl></section>`;
  }
  function chooseHTML(e) {
    if (!e.hall) return `<div class="zones">` + e.zones.map((z, i) => { const left = zoneLeft(e, S.si, z), v = S.z[z[0]] || 0; return `<div class="fv-row"><b id="z${i}">${z[1]}<small>${z[2]}${left < 15 ? `. ${left} left` : ''}</small></b><em>${z[3]} AZN</em>${counter(z[0], v, 0, Math.min(left, v + MAX - chosen().length), 'ticket', 'z' + i)}</div>` }).join('') + `</div><p class="fv-help">No numbered seats at this event. At most ${MAX} tickets in one order.</p>`;
    const all = seats(e, S.si), hall = HALLS[e.hall], bands = Object.keys(e.price), qb = S.qb && bands.includes(S.qb) ? S.qb : bands[1] || bands[0];
    const freeIn = b => all.filter(s => s.band === b && s.free).length;
    const quick = `<div class="qbox"><p id="q-l"><b>Let us choose</b>The best free seats side by side.</p><div class="qc">${counter('qn', S.qn, 1, MAX, 'seat', 'q-l')}<label class="qpick"><span class="vh">Price</span><select id="q-band" name="band" toolparamdescription="Price band">${bands.map(b => `<option value="${b}"${b === qb ? ' selected' : ''}>${BAND[b]}, ${e.price[b]} AZN</option>`).join('')}</select>${I('chev', 'fv-icon--sm')}</label><button class="fv-btn fv-btn--secondary fv-btn--sm" type="button" data-act="best">${I('spark', 'fv-icon--sm')}Find seats</button></div></div>`;
    const legend = `<ul class="legend" aria-label="Prices">${bands.map(b => `<li><button type="button" data-band="${b}" aria-pressed="${S.band === b}"><i class="b${b}"></i>${BAND[b]}<b>${e.price[b]} AZN</b></button></li>`).join('')}<li class="k"><i class="tkn"></i>Taken</li><li class="k"><i class="yrs"></i>Yours</li></ul>`;
    const blocks = hall.parts.flatMap(p => p.blocks.map((n, b) => { const ss = all.filter(s => s.part === p.id && s.block === b), fr = ss.filter(s => s.free); return `<button type="button" data-zoom="${p.id}${b}" aria-pressed="${S.zoom === p.id + b}"${fr.length ? '' : ' disabled'}><b>${p.name}, ${['left', 'centre', 'right'][b]}</b><span>${fr.length ? `from ${Math.min(...fr.map(s => s.price))} AZN` : 'Full'}</span><small>${fr.length} free</small></button>` }));
    const plan = hall.parts.map(p => {
      const cols = p.blocks.reduce((a, b) => a + b, 0), mid = (cols - 1) / 2; let h = `<div class="part${S.zoom && S.zoom[0] !== p.id ? ' hid' : ''}" data-part="${p.id}"><h4>${p.name}</h4>`;
      for (let row = 1; row <= p.rows; row++) {
        h += `<div class="rw" role="group" aria-label="${p.name}, row ${row}"><span class="hrn" aria-hidden="true">${row}</span>`;
        p.blocks.forEach((n, b) => {
          h += `<span class="bk${S.zoom && S.zoom !== p.id + b ? ' hid' : ''}">` + all.filter(s => s.part === p.id && s.row === row && s.block === b).map(s => {
            const on = S.seats.includes(s.id), y = -Math.round(((s.col - mid) / mid) ** 2 * 9), label = `${s.pn}, row ${s.row}, seat ${s.num}, ${s.free ? s.price + ' AZN' : 'taken'}`;
            return `<button type="button" class="hseat b${s.band}${S.band && S.band !== s.band ? ' sdim' : ''}" style="--y:${y}px" data-s="${s.id}" data-r="${p.id}${row}" data-c="${s.col}" aria-pressed="${on}" aria-label="${label}" title="${label}" tabindex="-1"${s.free ? '' : ' disabled'}>${on ? I('check') : ''}</button>`;
          }).join('') + '</span>';
        });
        h += `<span class="hrn" aria-hidden="true">${row}</span></div>`;
      }
      return h + '</div>';
    }).join('');
    const nz = S.zoom ? hall.parts.find(p => p.id === S.zoom[0]).blocks[+S.zoom[1]] : 10;
    return quick + `<div class="hall${S.zoom ? ' zoomed' : ''}">${legend}
 <div class="blocks"><p class="stg" aria-hidden="true">Stage</p><div class="bg" role="group" aria-label="Part of the hall">${blocks.join('')}</div><p class="fv-help">Choose a part of the hall to see its seats.</p></div>
 <div class="plan" id="plan" style="--n:${hall.parts[0].blocks.reduce((a, b) => a + b, 0)};--nz:${nz}"><p class="stg" aria-hidden="true">Stage</p>${plan}<svg class="sight" aria-hidden="true"><line/></svg></div>
 <p class="seatline" data-t="seatline" aria-hidden="true">Each square is a seat. ${small.matches ? 'Tap' : 'Click'} a free one to choose it.</p>
 <button class="fv-btn fv-btn--sm backhall" type="button" data-zoom="">${I('left', 'fv-icon--sm')}The whole hall</button></div>
<p class="fv-help">${freeIn(bands[0]) + bands.slice(1).reduce((a, b) => a + freeIn(b), 0)} seats free on this date. At most ${MAX} in one order.</p>`;
  }
  function bar() {
    const c = chosen(), e = get(S.ev), b = $('#buybar'); b.hidden = view !== 'event' || !c.length; document.body.classList.toggle('hasbar', !b.hidden);
    if (!c.length || !e) return; T('bbn', plural(c.length, e.hall ? 'seat' : 'ticket')); T('bbl', esc(seatWords())); T('bbp', az(total()));
  }
  function drawChoose(keep) {
    const e = get(S.ev); if (!e) return; const f = keep && document.activeElement?.dataset.s;
    L('choose', chooseHTML(e)); rove(f); bar(); save();
  }
  function rove(id) {   // one seat takes the Tab key; the arrow keys move between seats
    const p = $('#plan'); if (!p) return; const el = (id && $(`.hseat[data-s="${id}"]`, p)) || $('.hseat[aria-pressed=true]', p) || $('.hseat:not(:disabled)', p);
    if (el) { el.tabIndex = 0; if (id) el.focus({preventScroll: true}) }
  }
  function sight(btn) {  // a gold line from the new seat to the stage, once
    const p = $('#plan'), ln = $('.sight line'), st = $('#plan .stg'); if (!btn || !p || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const a = p.getBoundingClientRect(), b = btn.getBoundingClientRect(), c = st.getBoundingClientRect();
    ln.setAttribute('x1', b.left + b.width / 2 - a.left); ln.setAttribute('y1', b.top - a.top); ln.setAttribute('x2', c.left + c.width / 2 - a.left); ln.setAttribute('y2', c.bottom - a.top);
    ln.classList.remove('run'); void ln.getBoundingClientRect(); ln.classList.add('run');
  }
  function toggleSeat(id) {
    const i = S.seats.indexOf(id); S.note = '';
    if (i >= 0) S.seats.splice(i, 1); else { if (S.seats.length >= MAX) return err(`You can book at most ${MAX} seats in one order.`); S.seats.push(id) }
    err(''); drawChoose(true); if (i < 0) sight($(`.hseat[data-s="${id}"]`));
  }
  function best() {      // the best free seats side by side: nearest the stage, then nearest the middle
    const e = get(S.ev), all = seats(e, S.si), band = $('#q-band').value, n = S.qn; let pick = null, score = 1e9; S.qb = band;
    const rows = {}; all.filter(s => s.band === band).forEach(s => (rows[s.part + '|' + s.row + '|' + s.block] ||= []).push(s));
    for (const r of Object.values(rows)) for (let i = 0; i + n <= r.length; i++) {
      const run = r.slice(i, i + n); if (!run.every(s => s.free)) continue;
      const mid = run.reduce((a, s) => a + s.col, 0) / n, sc = run[0].row * 3 + (run[0].part === 'B' ? 6 : 0) + Math.abs(mid - (run[0].cols - 1) / 2);
      if (sc < score) { score = sc; pick = run }
    }
    if (!pick) return err(`There are no ${n} free seats side by side at this price. Try fewer seats or another price.`);
    S.seats = pick.map(s => s.id); S.note = ''; if (small.matches) S.zoom = pick[0].part + pick[0].block; err(''); drawChoose();
    const el = $(`.hseat[data-s="${pick[0].id}"]`); sight(el); T('seatline', `<b>We chose:</b> ${esc(seatWords())}. You can change them on the plan.`);
    el?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }
  function err(t) { const p = $('#e-seat'); if (p) { p.textContent = t; p.hidden = !t } }

  /* ----- details, pay, tickets ----- */
  const holdHTML = () => `<p class="holdbar" role="timer" aria-live="off">${I('clock')}<span>Your ${get(S.ev)?.hall ? 'seats are' : 'tickets are'} kept for <b data-t="clock">10:00</b></span><button type="button" data-act="soon">In this design: jump to the last 10 seconds</button></p>`;
  function side() {
    const e = get(S.ev), c = chosen(); if (!e) return; const s = e.ses[S.si];
    L('items', `<li class="sel"><img src="/assets/events/p/${e.pic}-s.webp" width="480" height="360" alt=""><div><b>${esc(e.t)}</b><span>${full(s[0])}, ${s[1]}</span><span>${esc(e.v)}</span></div></li>` +
      (e.hall ? c.map(x => `<li class="seat"><span><b>${x.short}</b>${x.pn}, ${x.band}</span><span>${x.price} AZN</span><button type="button" data-rm="${x.id}" aria-label="Remove ${x.line}">Remove</button></li>`).join('') : e.zones.filter(z => S.z[z[0]]).map(z => `<li class="seat"><span><b>${S.z[z[0]]} × ${z[1]}</b>${z[2]}</span><span>${S.z[z[0]] * z[3]} AZN</span><button type="button" data-rm="${z[0]}" aria-label="Remove ${z[1]}">Remove</button></li>`).join('')) +
      `<li><a class="fv-link" href="#event-${e.id}${S.si ? '-s' + (S.si + 1) : ''}">Change ${e.hall ? 'seats' : 'tickets'}</a></li>`);
    L('sum', `<div><dt>${plural(c.length, 'ticket')}</dt><dd>${az(total())}</dd></div><div class="tot"><dt>Total</dt><dd>${az(total())}</dd></div>`);
    L('rule', `<p><b>Cancelling</b>${esc(e.cancel)} If the event is called off, you get all of your money back.</p>`);
    T('paybtn', `Pay ${num(total())} AZN`); T('paysum', az(total()));
    L('hold1', holdHTML()); L('hold2', holdHTML()); tick();
  }
  const code = n => 'R2R-' + (Math.floor(rnd(S.ev + S.si + n) * 9e5) + 1e5).toString(36).toUpperCase() + '-' + (n + 1);
  function qr(seed) {    // a drawn stand-in for the entry code, not a real one
    let h = ''; const eye = (x, y) => `<path d="M${x} ${y}h7v7h-7z M${x + 1} ${y + 1}v5h5v-5z M${x + 2} ${y + 2}h3v3h-3z"/>`;
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) { if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) continue; if (rnd(seed + x + '.' + y) < .5) h += `<path d="M${x} ${y}h1v1h-1z"/>` }
    return `<svg viewBox="-1 -1 23 23" fill="#0B1B3F" fill-rule="evenodd" role="img" aria-label="Sample code">${eye(0, 0)}${eye(14, 0)}${eye(0, 14)}${h}</svg>`;
  }
  function booked() {
    const e = get(S.ev), c = chosen(); if (!e || !S.paid) { T('bktitle', 'No tickets yet'); T('bksub', 'Choose an event first.'); L('tickets', ''); L('next', ''); return }
    const s = e.ses[S.si];
    T('bktitle', c.length === 1 ? 'Your ticket is ready' : `Your ${c.length} tickets are ready`); T('bksub', `Paid ${num(total())} AZN. Keep this page open, or find them in My trips.`);
    L('tickets', c.map((x, n) => `<li class="tk tke"><div class="l"><p class="kd">${ONE[e.k]}</p><h2>${esc(e.t)}</h2><p class="w">${full(s[0])}, ${s[1]}</p><p>${esc(e.v)}</p>${e.hall ? `<dl class="seatdl"><div><dt>Part</dt><dd>${x.pn}</dd></div><div><dt>Row</dt><dd>${x.short.match(/\d+/)[0]}</dd></div><div><dt>Seat</dt><dd>${x.short.match(/seat (\d+)/)[1]}</dd></div></dl>` : `<p class="zn">${x.line}</p>`}<p>${esc(S.name)}</p></div><div class="r"><div class="qr">${qr(code(n))}</div><b>${code(n)}</b>Sample, not valid at the door</div></li>`).join(''));
    L('next', [['Before you go', 'Open your tickets on this page or in My trips, and keep your phone charged.'], ['At the door', `Doors open ${e.doors.toLowerCase()} the start. ${c.length > 1 ? 'Each person shows their own code.' : 'Show your code.'}`], ['Getting there', `${esc(e.where)}. <a class="fv-link" href="https://ride2room.com/baku/transfers">Get a ride to the door</a>`], ['Cancelling', esc(e.cancel)]].map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join(''));
  }
  function tick() {
    if (!S.hold || S.paid) return; const left = S.hold - Date.now();
    if (left <= 0) { if (view === 'details' || view === 'pay') { S.hold = 0; S.seats = []; S.z = {}; S.note = 'expired'; save(); location.hash = `event-${S.ev}${S.si ? '-s' + (S.si + 1) : ''}` } return }
    const s = Math.ceil(left / 1000); T('clock', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); $$('.holdbar').forEach(x => x.classList.toggle('late', s <= 60));
  }
  setInterval(tick, 1000);

  /* ----- which view is showing ----- */
  let view = 'events';
  function route() {
    const h = location.hash.slice(1); let v = 'events', m;
    if ((m = h.match(/^event-(.+?)(?:-s(\d))?$/)) && get(m[1])) {
      v = 'event'; const si = Math.min(get(m[1]).ses.length, +(m[2] || 1)) - 1;
      if (S.ev !== m[1] || S.si !== si || S.paid) { if (S.ev !== m[1] || S.si !== si) S.note = ''; S.ev = m[1]; S.si = si; S.seats = []; S.z = {}; S.hold = 0; S.paid = false; S.zoom = ''; S.band = '' }
    } else if (['details', 'pay'].includes(h) && chosen().length && !S.paid) v = h;
    else if (h === 'booked' && S.paid) v = h;
    else if ((m = h.match(/^events(?:-(all|concert|theatre|kids))?(?:-d(\d\d)(\d\d))?$/))) { S.kind = m[1] && m[1] !== 'all' ? m[1] : ''; S.day = m[2] ? days('').find(d => d.slice(5) === `${m[2]}-${m[3]}`) || '' : '' }
    view = v; $$('.v').forEach(s => s.classList.toggle('on', s.id === v)); document.body.dataset.v = v;
    const e = get(S.ev);
    if (v === 'events') { L('kinds', R.kinds(S.kind, S.day)); L('dstrip', R.dstrip(S.kind, S.day)); L('agenda', R.agenda(S.kind, S.day)) }
    if (v === 'event') { L('event', eventHTML(e)); drawChoose() }
    if (v === 'details' || v === 'pay') { side(); $$('[data-k]').forEach(i => i.value = S[i.dataset.k]); $('#payerr').hidden = true }
    if (v === 'booked') booked();
    bar(); save();
    document.title = (v === 'event' ? e.t : $('#' + v).dataset.title) + ' | Ride2Room';
    $$('[data-cur]').forEach(i => i.value = S.cur);
    if (route.ran) { scrollTo(0, 0); $(`#h-${v}`)?.focus({preventScroll: true}) } route.ran = true;
  }
  addEventListener('hashchange', route);

  /* ----- everything a person can press ----- */
  const ACT = {
    best, paid() { S.paid = true; S.hold = 0; save(); location.hash = 'booked' }, payno() { $('#payerr').hidden = false },
    soon() { S.hold = Date.now() + 10500; tick() }, cal() { toast('In this design no file is saved. On the site this adds the event to your calendar') }, again() {}
  };
  document.addEventListener('click', ev => {
    const t = ev.target, mn = $('#menu'), a = t.closest('[data-later],[data-menu],[data-close],[data-act],[data-q],[data-s],[data-band],[data-zoom],[data-rm]');
    if (!a) { if (t.closest('.menu a')) mn.close(); return } const d = a.dataset;
    if ('later' in d) { ev.preventDefault(); return toast(`${d.later} is not part of this design`) }
    if ('menu' in d) return mn.showModal(); if ('close' in d) return mn.close();
    if (d.act) return ACT[d.act]();
    if (d.s) return toggleSeat(d.s);
    if (d.band !== undefined) { S.band = S.band === d.band ? '' : d.band; return drawChoose() }
    if (d.zoom !== undefined) { S.zoom = d.zoom; drawChoose(); return (d.zoom ? $('#plan') : $('.blocks')).scrollIntoView({block: 'nearest'}) }
    if (d.q) { const [k, by] = d.q.split('|'); S.note = ''; if (k === 'qn') S.qn = Math.max(1, Math.min(MAX, S.qn + +by)); else S.z[k] = Math.max(0, (S.z[k] || 0) + +by); err(''); return drawChoose() }
    if (d.rm) { if (get(S.ev).hall) S.seats = S.seats.filter(x => x !== d.rm); else delete S.z[d.rm]; save(); if (!chosen().length) { S.hold = 0; return location.hash = `event-${S.ev}${S.si ? '-s' + (S.si + 1) : ''}` } return side() }
  });
  $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close() }));
  document.addEventListener('change', ev => {
    const i = ev.target;
    if (i.name === 'ses') return location.hash = `event-${S.ev}${+i.value ? '-s' + (+i.value + 1) : ''}`;
    if (i.id === 'q-band') { S.qb = i.value; return save() }
    if ('cur' in i.dataset) { S.cur = i.value; return route() }
  });
  document.addEventListener('input', ev => { const k = ev.target.dataset.k; if (k) { S[k] = ev.target.value; save() } });
  document.addEventListener('submit', ev => {
    ev.preventDefault(); const f = ev.target;
    if (f.id === 'fseat') { if (!chosen().length) return err(get(S.ev).hall ? 'Choose at least one seat first.' : 'Choose at least one ticket first.'); S.hold = Date.now() + HOLD_MS; S.note = ''; save(); return location.hash = 'details' }
    if (f.id === 'fdet') {
      const bad = [['name', !S.name.trim(), 'Type your name, as on your passport or card.'], ['mail', !/^\S+@\S+\.\S+$/.test(S.email.trim()), 'Type an email address like name@example.com.']]; let first;
      bad.forEach(([id, wrong, text]) => { const p = $('#e-' + id); p.textContent = text; p.hidden = !wrong; $('#d-' + id).setAttribute('aria-invalid', wrong); if (wrong && !first) first = $('#d-' + id) });
      if (first) return first.focus(); location.hash = 'pay';
    }
  });
  document.addEventListener('keydown', ev => {   // arrow keys on the seat plan
    const b = ev.target.closest?.('.hseat'); if (!b || !ev.key.startsWith('Arrow')) return; ev.preventDefault();
    const free = $$('#plan .hseat:not(:disabled)').filter(x => x.offsetParent), c = +b.dataset.c, rows = [...new Set($$('#plan .hseat').map(x => x.dataset.r))], ri = rows.indexOf(b.dataset.r); let to;
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { const dir = ev.key === 'ArrowLeft' ? -1 : 1; to = free.filter(x => x.dataset.r === b.dataset.r && (+x.dataset.c - c) * dir > 0).sort((x, y) => (+x.dataset.c - +y.dataset.c) * dir)[0] }
    else { const dir = ev.key === 'ArrowUp' ? -1 : 1; for (let r = ri + dir; r >= 0 && r < rows.length && !to; r += dir) to = free.filter(x => x.dataset.r === rows[r]).sort((x, y) => Math.abs(+x.dataset.c - c) - Math.abs(+y.dataset.c - c))[0] }
    if (to) { b.tabIndex = -1; to.tabIndex = 0; to.focus() }
  });
  const say = ev => { const b = ev.target.closest?.('.hseat'); if (b) T('seatline', esc(b.getAttribute('aria-label'))) };
  document.addEventListener('mouseover', say); document.addEventListener('focusin', say);
  small.addEventListener('change', () => { if (view === 'event') drawChoose() });
  const boot = d => { if (d && d.ev !== undefined) Object.assign(S, d); route() };
  self.claude?.hot?.ready ? self.claude.hot.ready(boot) : boot();
})();
