/* Community preview: routing on the hash and the small things a person can do. Samples only, nothing is sent. */
(function () {
  'use strict';
  var D = document, $ = function (s, r) { return (r || D).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); };
  var KEY = 'r2r-social-v1', DATA = window.R2R;
  var fresh = function () { return { ok: false, after: '', follow: {}, thanks: {}, saved: {}, open: {}, asked: {}, req: '', blocked: [], story: '', chat: [] }; };
  var S = fresh();
  try { var raw = localStorage.getItem(KEY); if (raw) S = Object.assign(fresh(), JSON.parse(raw)); } catch (e) {}
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  var CHECK = '<svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 L10 17.5 L19 7"/></svg>';
  var STAR = '<svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6 L14.6 9.1 L20.6 9.9 L16.2 14.1 L17.3 20.1 L12 17.2 L6.7 20.1 L7.8 14.1 L3.4 9.9 L9.4 9.1 Z"/></svg>';
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---- toasts ---- */
  function toast(text, undo) {
    var t = D.createElement('div'); t.className = 'fv-toast'; t.style.pointerEvents = 'auto';
    t.innerHTML = '<span>' + esc(text) + '</span>';
    if (undo) { var b = D.createElement('button'); b.type = 'button'; b.className = 'fv-link'; b.textContent = 'Undo'; b.onclick = function () { undo(); t.remove(); }; t.appendChild(b); }
    $('#toasts').appendChild(t); setTimeout(function () { t.remove(); }, undo ? 7000 : 4200);
  }

  /* ---- phone numbers, emails and links never pass between travellers ---- */
  function scrub(text) {
    var out = text.replace(/(https?:\/\/|www\.)\S+/gi, '[removed]').replace(/\S+@\S+\.\S+/g, '[removed]').replace(/@\w{3,}/g, '[removed]').replace(/(\+?\d[\d\s().-]{6,}\d)/g, '[removed]');
    return { text: out, cut: out !== text };
  }

  /* ---- views ---- */
  function show() {
    var id = (location.hash || '#community').slice(1), v = D.getElementById(id);
    if (!v || !v.classList.contains('v')) { id = 'community'; v = D.getElementById(id); }
    $$('.v.on').forEach(function (x) { x.classList.remove('on'); }); v.classList.add('on');
    D.body.dataset.v = id; D.body.dataset.area = v.dataset.area;
    D.body.classList.toggle('has-act', !!$('.act', v));
    D.title = v.dataset.title + ' | Ride2Room';
    $$('[data-nav]').forEach(function (a) { if (v.dataset.area === 'community') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $$('dialog[open]').forEach(function (d) { d.close(); });
    paint(); window.scrollTo(0, 0);
    var h = $('h1', v); if (h && shown) h.focus({ preventScroll: true });
    shown = true;
  }
  var shown = false;
  function go(h) { if (location.hash === '#' + h) show(); else location.hash = h; }

  /* ---- everything that depends on what the person has done ---- */
  function paint() {
    $$('[data-follow]').forEach(function (b) { var on = !!S.follow[b.dataset.follow]; b.setAttribute('aria-pressed', on); b.textContent = on ? 'Following' : 'Follow'; });
    $$('[data-fol]').forEach(function (b) { var p = b.dataset.fol; b.textContent = DATA.people[p].fol + (S.follow[p] ? 1 : 0); });
    $$('[data-thanks]').forEach(function (b) { var on = !!S.thanks[b.dataset.thanks]; b.setAttribute('aria-pressed', on); b.children[1].textContent = on ? 'Thanked' : 'Say thanks'; $('[data-count]', b).textContent = +b.dataset.n + (on ? 1 : 0); });
    $$('[data-savebtn]').forEach(function (b) { var on = !!S.saved[b.dataset.savebtn]; b.setAttribute('aria-pressed', on); b.children[1].textContent = on ? 'Saved to your trips' : 'Save'; });
    var any = false;
    $$('#fol-list>li').forEach(function (li) { var on = !!S.follow[li.dataset.by]; li.hidden = !on; any = any || on; });
    $('#fol-list').hidden = !any; $('#fol-none').hidden = any;
    /* identity */
    $$('.fv-avatar[data-p=anna]').forEach(function (a) { if (S.ok && !$('.fv-avatar__ok', a)) a.insertAdjacentHTML('beforeend', '<span class="fv-avatar__ok" title="Identity checked">' + CHECK + '</span>'); });
    var bd = $('#me .badges a[href="#verify"]'); if (bd && S.ok) bd.outerHTML = '<span class="fv-badge fv-badge--success">' + CHECK + 'Identity checked</span>';
    /* own rides */
    $$('[data-mine]').forEach(function (li) {
      var id = li.dataset.mine, st = $('[data-mstate]', li), b = $('[data-mbtn]', li);
      if (id === 'my-gabala' && S.req === 'yes') { st.textContent = 'Shared with Sofia'; b.textContent = 'Open'; b.href = '#shared-my-gabala'; }
      else if (S.open[id]) { st.textContent = id === 'my-gabala' && S.req === 'new' ? 'Shared. Sofia asks to join' : 'Shared. No requests yet'; b.textContent = id === 'my-gabala' && S.req === 'new' ? 'Answer' : 'Change'; b.href = id === 'my-gabala' && S.req === 'new' ? '#requests' : '#open-' + id; }
      else { st.textContent = 'Only you'; b.textContent = 'Share'; b.href = '#open-' + id; }
    });
    $$('[data-open]').forEach(function (f) { $('[type=submit]', f).textContent = S.open[f.dataset.open] ? 'Save' : 'Share this ride'; });
    var nw = S.req === 'new';
    $$('[data-bell]').forEach(function (n) { n.hidden = !nw; }); $('#bell').setAttribute('aria-label', nw ? 'Messages, 1 new' : 'Messages');
    $$('[data-reqn]').forEach(function (n) { n.hidden = !nw; });
    var art = $('#req-sofia'), none = $('#rq-in-none');
    art.hidden = !(S.req === 'new' || S.req === 'yes'); none.hidden = !art.hidden;
    if (S.req === 'yes') $('[data-req-btns]', art).innerHTML = '<a class="fv-btn fv-btn--primary" href="#shared-my-gabala">Open the shared ride</a>';
    var al = $('#asked-list'), ids = Object.keys(S.asked);
    al.innerHTML = ids.map(function (id) { var r = DATA.rides[id]; return '<li><a href="#ride-' + id + '"><span class="rt"><b>' + esc(r.frm) + ' to ' + esc(r.to) + '</b><span class="p">' + r.seat + ' AZN</span></span><span class="wh"><span>' + r.day + '</span><span>Waiting for ' + esc(r.by.split(' ')[0]) + '’s answer</span></span></a></li>'; }).join('');
    $('#asked-none').hidden = ids.length > 0;
    $$('[href^="#join-"]').forEach(function (a) { var id = a.getAttribute('href').slice(6); if (S.asked[id] && a.classList.contains('fv-btn')) { a.textContent = 'Request sent'; a.href = '#asked-' + id; a.removeAttribute('data-needs-id'); } });
    /* blocked */
    var bl = $('#blocked'); $$('li[data-b]:not([data-b=old])', bl).forEach(function (x) { x.remove(); });
    S.blocked.forEach(function (p) { bl.insertAdjacentHTML('beforeend', '<li data-b="' + p + '"><span class="who"><span><b>' + esc(DATA.people[p].n) + '</b></span></span><button class="fv-btn fv-btn--ghost fv-btn--sm" type="button" data-unblock>Unblock</button></li>'); });
    $$('.sl>li[data-by], #stories [data-tags]').forEach(function () {});
    var dn = $('#draft-note');
    if (S.story === 'out') dn.innerHTML = '<span class="fv-avatar fv-avatar--sm fv-avatar--chista" aria-hidden="true">C</span><div><p><b>Your story “Three slow days in Baku” is published.</b> Everyone can read it. You can take it down from your profile at any time.</p></div>';
    dn.hidden = S.story === 'gone';
    $$('#chat .mine-msg').forEach(function (x) { x.remove(); });
    S.chat.forEach(function (m) { addMsg(m, true); });
  }
  function addMsg(text, mine) { var d = D.createElement('div'); d.className = 'fv-msg' + (mine ? ' fv-msg--user mine-msg' : ' mine-msg'); d.innerHTML = (mine ? '' : '<span class="fv-avatar fv-avatar--sm" data-c="4" aria-hidden="true"><img src="/assets/community/p/av-sofia.webp" alt=""></span>') + '<div class="fv-msg__body">' + esc(text) + '</div>'; $('#chat').appendChild(d); }

  /* an empty state for requests, with a way to see a sample in the preview */
  $('#rq-in').insertAdjacentHTML('beforeend', '<div class="fv-empty" id="rq-in-none" style="padding-inline:0"><svg class="way" viewBox="0 0 150 44" aria-hidden="true"><path d="M6 36 C40 36 50 8 84 8 S130 30 144 12"/></svg><b class="h3">Nobody has asked yet</b><p>When you share a ride, requests to join it show up here.</p><a class="fv-btn fv-btn--outline fv-btn--sm" href="#open-my-gabala">Share a ride</a><button class="fv-link" type="button" data-sample-req>In this preview: show a sample request</button></div>');

  function needId(after) { if (S.ok) return false; S.after = after; keep(); toast('One step first: check your identity.'); go('verify'); return true; }
  function sofiaAsks() { if (S.req) return; S.req = 'new'; S.open['my-gabala'] = true; keep(); paint(); toast('Sofia L. asks to join your ride to Gabala.'); }
  function block(p) {
    if (!p || p === 'anna' || S.blocked.indexOf(p) > -1) return;
    S.blocked.push(p); delete S.follow[p]; keep(); paint();
    toast(DATA.people[p].n + ' is blocked.', function () { S.blocked = S.blocked.filter(function (x) { return x !== p; }); keep(); paint(); });
  }
  function sure(title, text, label, fn) { $('#t-sure').textContent = title; $('#p-sure').textContent = text; var b = $('#b-sure'); b.textContent = label; b.onclick = function () { $('#d-sure').close(); fn(); }; $('#d-sure').showModal(); }
  var ctx = {};

  /* ---- clicks ---- */
  D.addEventListener('click', function (ev) {
    var t = ev.target.closest('button,a,dialog'); if (!t) return;
    if (t.tagName === 'DIALOG') { if (ev.target === t) t.close(); return; }
    var d = t.dataset;
    if ('x' in d) { t.closest('dialog').close(); return; }
    if ('menu' in d) { $('#menu').showModal(); return; }
    if (t.closest('#menu') && t.tagName === 'A') $('#menu').close();
    if ('needsId' in d && t.tagName === 'A') { if (needId(t.getAttribute('href').slice(1))) ev.preventDefault(); return; }
    if (d.follow) { var p = d.follow; S.follow[p] = !S.follow[p]; if (!S.follow[p]) delete S.follow[p]; keep(); paint(); toast(S.follow[p] ? 'You follow ' + DATA.people[p].n + '. New stories show under Following.' : 'You no longer follow ' + DATA.people[p].n + '.'); return; }
    if (d.thanks) { S.thanks[d.thanks] = !S.thanks[d.thanks]; keep(); paint(); return; }
    if (d.savebtn) { S.saved[d.savebtn] = !S.saved[d.savebtn]; keep(); paint(); if (S.saved[d.savebtn]) toast('Saved. You find it under Trips.'); return; }
    if ('helpful' in d) { var on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on); $('[data-count]', t).textContent = +d.n + (on ? 1 : 0); return; }
    if (d.copy || d.do === 'copy') { var url = location.href.split('#')[0] + '#' + (d.copy || D.body.dataset.v); try { navigator.clipboard.writeText(url).catch(function () {}); } catch (e) {} if (t.closest('dialog')) t.closest('dialog').close(); toast('Link copied.'); return; }
    if (d.tag) { $$('[data-tag]').forEach(function (b) { b.setAttribute('aria-pressed', b === t); }); var n = 0; $$('#stories [data-tags]').forEach(function (x) { var on = d.tag === 'all' || (' ' + x.dataset.tags + ' ').indexOf(' ' + d.tag + ' ') > -1; x.hidden = !on; if (x.classList.contains('feat')) x.style.display = on ? '' : 'none'; n += on; }); $('#no-stories').hidden = n > 0; return; }
    if (d.rvf) { $$('[data-rvf]').forEach(function (b) { b.setAttribute('aria-pressed', b === t); }); $$('#rv-list>li').forEach(function (li) { li.hidden = d.rvf === 'photo' && !$('.thumbs', li); }); return; }
    if (d.rq) { $$('[data-rq]').forEach(function (b) { b.setAttribute('aria-pressed', b === t); }); $$('#q-list>li').forEach(function (li) { li.hidden = d.rq !== 'all' && li.dataset.st !== d.rq; }); return; }
    if (d.step) { var o = $('output', t.parentNode), k = o.dataset.k, f = t.closest('form'), v = +o.textContent + +d.step; var max = k === 'seats' ? +f.dataset.free : k === 'offer' ? 2 : 4, min = k === 'seats' || k === 'offer' ? 1 : 0; o.textContent = Math.max(min, Math.min(max, v)); calc(f); return; }
    if ('say' in d) { var ta = $('textarea', t.closest('form')); ta.value = (ta.value ? ta.value.replace(/\s*$/, ' ') : '') + t.textContent; ta.focus(); return; }
    if (t.getAttribute('role') === 'tab') { $$('[role=tab]', t.parentNode).forEach(function (b) { var on = b === t; b.setAttribute('aria-selected', on); D.getElementById(b.getAttribute('aria-controls')).hidden = !on; }); return; }
    if ('more' in d) { ctx = { kind: d.kind, name: d.name, person: d.person }; var own = !ctx.person || ctx.person === 'anna'; $('#d-more [data-t=report]').textContent = 'Report ' + ctx.name; $('#d-more [data-do=block]').parentNode.hidden = own; if (!own) $('#d-more [data-t=block]').textContent = 'Block ' + DATA.people[ctx.person].n; $('#d-more [data-do=hide]').parentNode.hidden = ctx.kind !== 'story';
      if (d.direct === 'report') openReport(); else $('#d-more').showModal(); return; }
    if (d.do === 'hide') { $('#d-more').close(); toast('You will see fewer stories like this.'); return; }
    if (d.do === 'report') { $('#d-more').close(); openReport(); return; }
    if (d.do === 'block') { $('#d-more').close(); block(ctx.person); return; }
    if ('unblock' in d) { var li = t.closest('li'), b = li.dataset.b; if (b === 'old') li.remove(); else { S.blocked = S.blocked.filter(function (x) { return x !== b; }); keep(); paint(); } toast('Unblocked.'); return; }
    if ('sampleReq' in d) { sofiaAsks(); return; }
    if (d.accept) { $('#d-yes').showModal(); return; }
    if ('yes' in d) { $('#d-yes').close(); S.req = 'yes'; keep(); toast('Sofia has paid for her seat. You share the ride.'); go('shared-my-gabala'); return; }
    if (d.decline) { S.req = 'no'; keep(); paint(); toast('You said no. Sofia is told the seat is not free.', function () { S.req = 'new'; keep(); paint(); }); return; }
    if ('trust' in d) { toast('Link copied. It shows the live ride on Sun 24 Jan only.'); return; }
    if ('leave' in d) { sure('Stop sharing with Sofia?', 'Sofia gets her 48 AZN back and is told today. Your own ride stays booked at 96 AZN.', 'Stop sharing', function () { S.req = 'no'; keep(); toast('The ride is yours alone again.'); go('together'); }); return; }
    if ('del' in d) { sure('Delete your public profile?', 'Your stories, questions and followers go for good. Your bookings, and your reviews without your name, stay.', 'Delete the profile', function () { toast('In this preview nothing is deleted.'); }); return; }
    if ('dropDraft' in d) { sure('Throw the draft away?', 'The draft goes. Your trip stays under Trips, and you can ask Chista for a new draft later.', 'Throw it away', function () { S.story = 'gone'; keep(); go('community'); }); return; }
    if ('rm' in d) { t.closest('.ph').remove(); return; }
    if (d.star) { $$('[data-star]').forEach(function (b) { b.setAttribute('aria-checked', +b.dataset.star <= +d.star); }); t.closest('.pick-stars').dataset.v = d.star; $('#rv-err').hidden = true; return; }
    if ('reset' in d) { S = fresh(); keep(); location.hash = 'community'; location.reload(); return; }
    if (t.id === 'v-go') { S.ok = true; var a = S.after || 'together'; S.after = ''; keep(); toast('Your identity is checked. You do this only once.'); go(a); return; }
  });
  function openReport() { $('#report-form').reset(); $('#rp-err').hidden = true; var own = !ctx.person || ctx.person === 'anna'; $('#rp-block').closest('label').hidden = own; if (!own) $('[data-t=alsoblock]').textContent = 'Also block ' + DATA.people[ctx.person].n; $('#d-report').showModal(); }
  function calc(f) {
    var g = function (k) { var o = $('[data-k=' + k + ']', f); return o ? +o.textContent : 0; };
    if (f.dataset.join) { $('[data-total]', f).textContent = g('seats') * +f.dataset.seat; var pts = g('bs') + g('bm') * 2 + g('bl') * 3, ok = pts <= +f.dataset.free * 2, fit = $('[data-fit]', f); fit.classList.toggle('no', !ok); $('span', fit).textContent = ok ? 'It fits.' : 'Too much for this car. Take fewer or smaller bags, or book your own ride.'; $('[type=submit]', f).disabled = !ok; }
    if (f.dataset.open) { var n = g('offer'); $('[data-offer-txt]', f).textContent = n + (n === 1 ? ' seat' : ' seats'); }
  }

  /* ---- forms ---- */
  D.addEventListener('submit', function (ev) {
    var f = ev.target; ev.preventDefault();
    if (f.id === 'find') { var fr = f.from.value, to = f.to.value, day = f.day.value, n = 0; $$('#rides>li').forEach(function (li) { var on = (!fr || li.dataset.from === fr) && (!to || li.dataset.to === to) && (!day || li.dataset.day === day); li.hidden = !on; n += on; }); $('#no-rides').hidden = n > 0; return; }
    if (f.dataset.join) { var id = f.dataset.join; if (needId('join-' + id)) return; var m = scrub(f.message.value); if (m.cut) toast('We removed a number, email or link from your message.'); S.asked[id] = 1; keep(); f.reset(); go('asked-' + id); return; }
    if (f.dataset.open) { var oid = f.dataset.open; if (needId('open-' + oid)) return; var was = S.open[oid]; S.open[oid] = 1; keep(); toast(was ? 'Saved.' : 'Your ride to ' + DATA.mine[oid].to + ' is shared. We tell you when someone asks.'); go('together'); if (oid === 'my-gabala' && !S.req) setTimeout(sofiaAsks, 5000); return; }
    if (f.id === 'chatf') { var i = f.message, c = scrub(i.value.trim()); if (!c.text) return; if (c.cut) toast('Numbers, emails and links are removed. Please keep talking here.'); S.chat.push(c.text); keep(); addMsg(c.text, true); i.value = ''; if (S.chat.length === 1) setTimeout(function () { addMsg('See you on Sunday.', false); }, 1600); return; }
    if ('ask' in f.dataset) { var q = scrub(f.question.value.trim()); if (!q.text) { f.question.focus(); return; } f.previousElementSibling.insertAdjacentHTML('beforeend', '<li><div class="q"><p>' + esc(q.text) + '</p></div><small>Anna W., just now. Waiting for an answer.</small></li>'); var em = $('.fv-muted', f.previousElementSibling); if (em && em.tagName === 'P') em.closest('li').remove(); f.reset(); toast(q.cut ? 'Sent. We removed a number, email or link.' : 'Your question is sent.'); return; }
    if (f.id === 'report-form') { if (!f.why.value) { $('#rp-err').hidden = false; return; } $('#d-report').close(); if ($('#rp-block').checked && !$('#rp-block').closest('label').hidden) block(ctx.person); toast('Report sent. Thank you. We tell you what we did.'); return; }
    if (f.id === 'story-form') { S.story = 'out'; keep(); toast('Your story is published.'); go('community'); return; }
    if (f.id === 'rv-form') { var st = +($('.pick-stars', f).dataset.v || 0); if (!st) { $('#rv-err').hidden = false; return; } var stars = ''; for (var k = 1; k <= 5; k++) stars += STAR.replace('fv-icon', 'fv-icon' + (k <= st ? ' f' : '')); $('#rv-list').insertAdjacentHTML('afterbegin', '<li><div class="hd"><span class="who"><span class="fv-avatar" data-c="1" aria-hidden="true">AW</span><span><b>Anna W.</b><small>Stayed in December 2026</small></span></span></div><p style="margin-top:12px"><span class="stars" role="img" aria-label="' + st + ' of 5 stars">' + stars + '</span> <span class="ok" style="margin-left:8px">' + CHECK + 'Booked with Ride2Room</span></p><p>' + esc(f.review.value.trim() || 'No words, only stars.') + '</p></li>'); f.reset(); $$('[data-star]').forEach(function (b) { b.setAttribute('aria-checked', false); }); toast('Your review is published. Thank you.'); go('reviews'); return; }
    if (f.id === 'pf-form') { toast('Saved.'); go('me'); return; }
    if (f.id === 'case-form') { if (!f.note.value.trim()) { $('#case-err').hidden = false; f.note.focus(); return; } $('#case-err').hidden = true; var lab = $('input[name=dec]:checked', f).nextElementSibling.firstChild.textContent; $('#case-log').insertAdjacentHTML('beforeend', '<li><time>14:16</time><span>You decided: ' + esc(lab) + '. “' + esc(f.note.value.trim()) + '”</span></li>'); toast('Decided and written in the change log.'); return; }
  });

  /* ---- photos chosen from the device stay in the browser ---- */
  D.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.id === 'v-doc' || t.id === 'v-face') { if (!t.files.length) return; var li = t.closest('li'); li.setAttribute('data-done', ''); $('.no', li).innerHTML = CHECK.replace('fv-icon', 'fv-icon fv-icon--sm'); $('label span', li).textContent = 'Photo chosen'; $('#v-go').disabled = $$('#vsteps li[data-done]').length < 3; return; }
    if (t.id === 'ns-file' || t.id === 'rv-file') { var lab = t.closest('label'); Array.prototype.slice.call(t.files, 0, 6).forEach(function (file) { var s = D.createElement('span'); s.className = 'ph'; var im = new Image(); im.alt = 'Your photo ' + file.name; im.src = URL.createObjectURL(file); s.appendChild(im); s.insertAdjacentHTML('beforeend', '<button type="button" data-rm aria-label="Take out this photo"><svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18"/></svg></button>'); lab.parentNode.insertBefore(s, lab); }); t.value = ''; return; }
    if (t.id === 'pf-photo' && t.files.length) { toast('Photo chosen. A person checks new profile photos before they show.'); return; }
    if (t.closest('#who-sees')) toast('Saved.');
  });

  window.addEventListener('hashchange', show);
  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(function () { return S; });
  if (hot && hot.ready) hot.ready(function (d) { if (d && d.follow) S = Object.assign(fresh(), d); show(); }); else show();
})();
