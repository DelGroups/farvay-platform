/* Version 2 of the community preview: feed, 24-hour stories, messages, Chista from a post, trip sharing from intent. Samples only, nothing is sent. */
(function () {
  'use strict';
  var D = document, $ = function (s, r) { return (r || D).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); };
  var KEY = 'r2r-social-v2', OLD = 'r2r-social-v1', X = window.R2R2;
  var fresh = function () { return { like: {}, save: {}, cm: {}, seen: {}, posted: null, story: false, dm: {}, sent: {}, share: '', tour: '', tix: '', intent: null, seat: false, gchat: [] }; };
  var S = fresh();
  try { var raw = localStorage.getItem(KEY); if (raw) S = Object.assign(fresh(), JSON.parse(raw)); } catch (e) {}
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function old() { try { return JSON.parse(localStorage.getItem(OLD) || '{}'); } catch (e) { return {}; } }
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function toast(text) { var t = D.createElement('div'); t.className = 'fv-toast'; t.style.pointerEvents = 'auto'; t.innerHTML = '<span>' + esc(text) + '</span>'; $('#toasts').appendChild(t); setTimeout(function () { t.remove(); }, 4200); }
  function scrub(text) { var out = text.replace(/(https?:\/\/|www\.)\S+/gi, '[removed]').replace(/\S+@\S+\.\S+/g, '[removed]').replace(/@\w{3,}/g, '[removed]').replace(/(\+?\d[\d\s().-]{6,}\d)/g, '[removed]'); return { text: out, cut: out !== text }; }
  function go(h) { location.hash = h; }
  function view() { return (location.hash || '#community').slice(1); }
  var AV = '<span class="fv-avatar fv-avatar--sm" data-c="1" data-p="anna" aria-hidden="true"><img src="/assets/community/p/av-anna.webp" alt=""></span>';
  function bub(text, mine, who) { return '<div class="fv-msg' + (mine ? ' fv-msg--user' : '') + ' x2">' + (mine ? '' : (who || '')) + '<div class="fv-msg__body">' + esc(text) + '</div></div>'; }

  /* ---- what depends on what the person has done ---- */
  function paint() {
    var o = old(), blocked = o.blocked || [];
    $$('[data-like]').forEach(function (b) { var on = !!S.like[b.dataset.like]; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Liked' : 'Like'); var c = $('[data-count]', b); if (c) c.textContent = +b.dataset.n + (on ? 1 : 0); });
    $$('[data-psave]').forEach(function (b) { var on = !!S.save[b.dataset.psave]; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Saved' : 'Save'); });
    $$('.post[data-by]').forEach(function (a) { if (a.id === 'f-p-mine') a.hidden = !S.posted; else a.hidden = blocked.indexOf(a.dataset.by) > -1; });
    $$('[data-grid=p-mine]').forEach(function (li) { li.hidden = !S.posted; });
    $$('[data-npost=anna]').forEach(function (b) { b.textContent = 1 + (S.posted ? 1 : 0); });
    if (S.posted) { $$('#f-p-mine [data-cap], #post-p-mine [data-cap]').forEach(function (c) { c.textContent = S.posted.cap; }); $$('#f-p-mine .who small, #post-p-mine .who small').forEach(function (c) { c.textContent = S.posted.place + ', just now'; }); }
    $$('[data-ring]').forEach(function (a) { var p = a.dataset.ring; if (p === 'anna') { a.classList.toggle('has', S.story); a.href = S.story ? '#story-anna' : '#new-post'; } else { if (S.seen[p]) a.setAttribute('data-seen', ''); else a.removeAttribute('data-seen'); var li = a.closest('li'); if (li) li.hidden = blocked.indexOf(p) > -1; } });
    /* comments */
    $$('[data-cms]').forEach(function (ul) { $$('.x2', ul).forEach(function (x) { x.remove(); }); (S.cm[ul.dataset.cms] || []).forEach(function (t) { ul.insertAdjacentHTML('beforeend', '<li class="x2"><span>' + AV + '</span><div><p><a href="#me"><b>Anna W.</b></a> ' + esc(t) + '</p><small>Just now</small></div></li>'); }); var no = $('[data-nocm]', ul.parentNode); if (no) no.hidden = ul.children.length > 0; });
    $$('[data-cmn]').forEach(function (n) { if (!n.dataset.base) n.dataset.base = n.textContent; n.textContent = +n.dataset.base + (S.cm[n.dataset.cmn] || []).length; });
    /* messages */
    var sof = S.dm.sofia;
    $$('[data-dmrq=sofia]').forEach(function (li) { li.hidden = !!sof; }); $$('[data-norq]').forEach(function (n) { n.hidden = !sof; });
    $$('[data-dmok=sofia]').forEach(function (li) { li.hidden = sof !== 'ok'; });
    $$('[data-rqn],[data-msgn]').forEach(function (n) { n.hidden = !!sof; });
    $$('[data-msgbtn]').forEach(function (a) { a.setAttribute('aria-label', sof ? 'Messages' : 'Messages, 1 request'); });
    var box = $('[data-rqbox=sofia]'), f = $('[data-dmf=sofia]'); if (box) { box.hidden = !!sof; f.hidden = sof !== 'ok'; if (sof === 'ok') f.removeAttribute('data-strict'); }
    $$('.chat').forEach(function (c) { $$('.x2', c).forEach(function (x) { x.remove(); }); });
    Object.keys(S.sent).forEach(function (k) { var c = D.getElementById('dm-' + k); if (c) S.sent[k].forEach(function (t) { c.insertAdjacentHTML('beforeend', bub(t, true)); }); });
    var gc = $('#gchat'); S.gchat.forEach(function (t) { gc.insertAdjacentHTML('beforeend', bub(t, true)); });
    /* trip sharing */
    var sh = S.share;
    $$('[data-matchb]').forEach(function (a) { a.hidden = false; if (sh === 'group') { a.href = '#group-shahdag'; $('b', a).textContent = 'Your group to Shahdag is ready'; $('.fv-link', a).textContent = 'Open the group'; } });
    $$('[data-mys=shahdag]').forEach(function (li) { li.hidden = !sh; var st = $('[data-mysst]', li), b = $('[data-mysbtn]', li); if (sh === 'asked') { st.textContent = 'You asked Mariam and Jonas. Waiting for their yes.'; } if (sh === 'group') { st.textContent = S.seat ? 'Your seat is confirmed.' : 'Everyone said yes. Confirm your seat.'; b.textContent = 'Open the group'; b.href = '#group-shahdag'; } });
    $$('[data-grp]').forEach(function (li) { li.hidden = sh !== 'group'; });
    var ms = $('[data-mstat]');
    if (ms) { ms.hidden = !(sh === 'asked' || sh === 'group'); $('[data-mstat-t]', ms).textContent = sh === 'group' ? 'Everyone said yes. ' : 'Your request is with Mariam and Jonas. '; $('[data-mstat-p]', ms).textContent = sh === 'group' ? 'Chista has asked our drivers for one van.' : 'They have 24 hours to answer. We tell you here and by email.'; }
    $$('[data-askbtn]').forEach(function (a) { if (sh === 'asked') { a.textContent = 'Request sent'; a.href = '#match-shahdag'; a.removeAttribute('data-needs-id'); a.setAttribute('aria-disabled', 'true'); } if (sh === 'group') { a.textContent = 'Open the group'; a.href = '#group-shahdag'; a.removeAttribute('data-needs-id'); a.removeAttribute('aria-disabled'); } });
    var off = $('[data-myoff]'); if (off) { off.hidden = !S.intent; if (S.intent) $('[data-myofft]', off).textContent = S.intent; }
    var gb = $('[data-gconfirm]');
    if (gb) { gb.hidden = S.seat; $('[data-gpr]').textContent = S.seat ? 'Your seat is confirmed' : 'Your part of the van'; $('[data-gseat]').textContent = S.seat ? 'Mariam and you have confirmed. Jonas has until Thu 4 Feb, 09:00.' : 'Mariam has confirmed. Jonas and you have until Thu 4 Feb, 09:00.'; }
    /* tours and tickets */
    var tr = S.tour, tk = S.tix;
    $$('[data-myt]').forEach(function (li) { li.hidden = !tr; $('[data-mytst]', li).textContent = { seat: 'Your seat in the group tour is booked.', asked: 'You asked for a private tour. Waiting for their yes.', group: 'Everyone said yes. Confirm your place.', paid: 'Your place in the private tour is confirmed.' }[tr] || ''; $('[data-mytbtn]', li).href = tr === 'group' || tr === 'paid' ? '#group-tour' : '#match-tour'; });
    var ts = $('[data-tstat]'); ts.hidden = !tr;
    $('[data-tstat-t]', ts).textContent = { seat: 'Your seat is booked. ', asked: 'Your request is with Aiko and Tomás. ', group: 'Everyone said yes. ', paid: 'Your place is confirmed. ' }[tr] || '';
    $('[data-tstat-p]', ts).innerHTML = { seat: 'The group tour now has four people and leaves for sure.', asked: 'They have 24 hours to answer.', group: '<a class="fv-link" href="#group-tour">Open the group</a>', paid: '<a class="fv-link" href="#group-tour">Open the group</a>' }[tr] || '';
    $('[data-tseatbox]').hidden = !!tr; $$('[data-tpriv]').forEach(function (a) { a.parentNode.hidden = !!tr; });
    $('[data-tgconfirm]').hidden = tr === 'paid'; $('[data-tgpr]').textContent = tr === 'paid' ? 'Your place is confirmed' : 'Your part of the tour'; $('[data-tgseat]').textContent = tr === 'paid' ? 'You have confirmed. Aiko and Tomás have until Fri 5 Feb, 09:30.' : 'Nobody has paid yet. You all have until Fri 5 Feb, 09:30.';
    $$('[data-myk]').forEach(function (li) { li.hidden = !tk; $('[data-mykst]', li).textContent = { asked: 'You asked to sit together. Waiting for their yes.', held: 'Seat 13 in row F is held for you. Buy your ticket.', paid: 'You have your ticket, seat 13 in row F.' }[tk] || ''; });
    var ks = $('[data-kstat]'); ks.hidden = !tk;
    $('[data-kstat-t]', ks).textContent = { asked: 'Your request is with Sofia and Jonas. ', held: 'Everyone said yes. ', paid: 'You have your ticket. ' }[tk] || '';
    $('[data-kstat-p]', ks).textContent = { asked: 'They have 24 hours to answer.', held: 'Three seats next to each other are held for 15 minutes.', paid: 'Seat 13, row F. It is in your trips.' }[tk] || '';
    $('[data-kseats]').hidden = !(tk === 'held' || tk === 'paid'); $('[data-k2]').textContent = tk === 'paid' ? 'Has bought' : 'Held until 18:42';
    var kb = $('[data-kbtn]'); kb.hidden = tk === 'paid'; kb.textContent = tk === 'held' ? 'Buy my ticket' : tk === 'asked' ? 'Request sent' : 'Ask to sit together'; $('[data-kpr]').textContent = tk === 'held' ? 'Seat 13, row F' : tk === 'paid' ? 'Bought' : 'You pay nothing now';
    if (tk === 'asked') kb.setAttribute('aria-disabled', 'true'); else kb.removeAttribute('aria-disabled');
    var v = view();
    if (v.indexOf('story-') === 0 && D.getElementById(v) && D.getElementById(v).classList.contains('sv')) story(v); else stopStory();
    if (v === 'story-anna' && !S.story) go('new-post');
  }

  /* ---- 24-hour stories ---- */
  var sv = null, si = 0, timer = 0, calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function stopStory() { clearTimeout(timer); sv = null; }
  function story(id) { var el = D.getElementById(id); if (sv === el) return; sv = el; si = 0; el.classList.toggle('paused', calm); $('[data-svpause]', el).setAttribute('aria-pressed', calm); slide(); var p = id.slice(6); S.seen[p] = 1; keep(); }
  function slide() {
    if (!sv) return; clearTimeout(timer);
    $$('figure', sv).forEach(function (f, i) { f.hidden = i !== si; });
    $$('.svbars i', sv).forEach(function (b, i) { b.className = i < si ? 'done' : ''; if (i === si) { void b.offsetWidth; b.className = sv.classList.contains('paused') ? 'done' : 'now'; } });
    if (!sv.classList.contains('paused')) timer = setTimeout(function () { step(1); }, 6000);
  }
  function step(d) { if (!sv) return; var n = +sv.dataset.n; si += d; if (si < 0) si = 0; if (si >= n) { var nx = sv.dataset.next; go(nx ? 'story-' + nx : 'community'); return; } slide(); }

  /* ---- Chista builds a trip ---- */
  var mods = { cheap: false, sheki: false, share: false };
  function draft(key) {
    var c = X.chista[key], f = D.getElementById('chf-' + key), out = D.getElementById('cho-' + key);
    var n = +f.people.value, nights = +f.nights.value, day = f.day.value || '2027-02-06', van = n > 3, k = van ? 1.55 : 1;
    var car = Math.round((mods.cheap ? c.car_low : c.car) * k), rooms = Math.ceil(n / 2), hotel = mods.cheap ? c.hotel_low : c.hotel, cls = (van ? 'Van ' : 'Sedan ') + (mods.cheap ? 'Economy' : 'Comfort');
    var rows = [], tot = 0, add = function (a, b, v) { rows.push('<li><span>' + a + '<small>' + b + '</small></span><span class="num">' + v + ' AZN</span></li>'); tot += v; };
    var carOut = mods.share ? Math.round(car * n / (n + 2)) : car;
    add('Car, Baku to ' + c.name, cls + ', ' + c.dur + (mods.share ? '. Shared with 2 more travellers, if we find them' : ''), carOut);
    add((mods.cheap ? c.hname_low : c.hname) + ', ' + nights + (nights > 1 ? ' nights' : ' night'), rooms + (rooms > 1 ? ' rooms' : ' room') + ', breakfast', hotel * rooms * nights);
    add(c.tix[0], 'Tickets for ' + n, c.tix[1] * n);
    var route = 'baku0-' + key + nights, names = ['Baku', c.name];
    if (mods.sheki) { add('Car, ' + c.name + ' to Sheki', cls + ', 1 h 30 min', Math.round((mods.cheap ? 48 : 58) * k)); add('Caravanserai rooms, Sheki, 1 night', rooms + (rooms > 1 ? ' rooms' : ' room'), (mods.cheap ? 50 : 70) * rooms); add('Car, Sheki to Baku', cls + ', 4 h 50 min', Math.round((mods.cheap ? 102 : 124) * k)); route += '-sheki1'; names.push('Sheki'); }
    else add('Car, ' + c.name + ' to Baku', cls + ', ' + c.dur, car);
    names.push('Baku'); route += '-baku0';
    $('[data-chway]', out).innerHTML = names.map(function (x) { return '<li>' + x + '</li>'; }).join('');
    $('[data-chrows]', out).innerHTML = rows.join('');
    $('[data-chtot]', out).textContent = tot + ' AZN';
    $('[data-chper]', out).textContent = 'About ' + Math.round(tot / n) + ' AZN a person. Today’s prices, so it can change until drivers and hotels answer.';
    var days = nights + 1 + (mods.sheki ? 1 : 0);
    $('[data-chsay]', out).textContent = 'Here is ' + days + ' days in ' + c.name + (mods.sheki ? ' and Sheki' : '') + ' for ' + n + (n > 1 ? ' people' : ' person') + ', leaving on ' + new Date(day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '. You see ' + c.see.join(', ') + '.' + (mods.share ? ' I turn sharing on for the car and tell you when someone goes your way.' : '');
    $('[data-chopen]', out).href = X.plan + '#plan--' + day + '--' + Math.min(n, 3) + 'a' + (n === 4 ? 2 : 0) + 'k--' + route;
    $$('[data-chmod]', out).forEach(function (b) { b.setAttribute('aria-pressed', !!mods[b.dataset.chmod]); });
    out.hidden = false; $('[data-chgo]', f).hidden = true;
  }

  /* ---- clicks ---- */
  var shareId = '';
  D.addEventListener('click', function (ev) {
    var t = ev.target.closest('button,a'); if (!t) return; var d = t.dataset;
    if ('reset' in d) { try { localStorage.removeItem(KEY); } catch (e) {} return; }
    if (d.like) { S.like[d.like] = !S.like[d.like]; if (!S.like[d.like]) delete S.like[d.like]; keep(); paint(); return; }
    if (d.psave) { S.save[d.psave] = !S.save[d.psave]; keep(); paint(); if (S.save[d.psave]) toast('Saved. You find it under Trips.'); return; }
    if (d.share) { shareId = d.share; $('#d-share').showModal(); return; }
    if (d.sendto) { $('#d-share').close(); toast('Sent to ' + t.textContent.replace('Send to ', '').trim() + '.'); return; }
    if ('tostory' in d) { $('#d-share').close(); S.story = true; keep(); paint(); toast('Added to your story for 24 hours.'); return; }
    if (t.closest('#d-share') && d.do === 'copy') { ev.stopPropagation(); var url = location.href.split('#')[0] + '#post-' + shareId; try { navigator.clipboard.writeText(url).catch(function () {}); } catch (e) {} $('#d-share').close(); toast('Link copied.'); return; }
    if (d.qa) { var box = t.closest('.askc'), was = t.getAttribute('aria-expanded') === 'true'; $$('[data-qa]', box).forEach(function (b) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-pressed', 'false'); }); $$('[data-ans]', box).forEach(function (p) { p.hidden = true; }); if (!was) { t.setAttribute('aria-expanded', 'true'); t.setAttribute('aria-pressed', 'true'); $('[data-ans="' + d.qa + '"]', box).hidden = false; } return; }
    if (d.askc) { ev.preventDefault(); go('post-' + d.askc); setTimeout(function () { var b = D.getElementById('chista-ask-' + d.askc); if (b) b.scrollIntoView({ block: 'center' }); }, 60); return; }
    if (d.svgo) { step(+d.svgo); return; }
    if ('svpause' in d) { var p = !sv.classList.contains('paused'); sv.classList.toggle('paused', p); t.setAttribute('aria-pressed', p); t.setAttribute('aria-label', p ? 'Play' : 'Pause'); clearTimeout(timer); if (!p) slide(); return; }
    if ('delstory' in d) { S.story = false; keep(); toast('Your story is deleted.'); go('community'); return; }
    if (d.pl) { $$('button[data-pl]').forEach(function (b) { b.setAttribute('aria-pressed', b === t); }); var n = 0; $$('#dgrid li').forEach(function (li) { var on = d.pl === 'All' || li.dataset.pl.indexOf(d.pl) > -1; li.hidden = !on; n += on; }); $('#dnone').hidden = n > 0; return; }
    if ('usecap' in d) { var ta = $('#np-cap'); ta.value = 'The Old City at its quietest hour.'; ta.focus(); return; }
    if (d.chmod) { mods[d.chmod] = !mods[d.chmod]; draft(t.closest('[data-chista]').dataset.chista); return; }
    if (d.dmyes) { S.dm[d.dmyes] = 'ok'; keep(); paint(); toast('Accepted. You can write to each other now.'); return; }
    if (d.dmno) { S.dm[d.dmno] = 'no'; keep(); toast('Deleted. Sofia is not told.'); go('messages'); return; }
    if (d.soon) { ev.preventDefault(); toast(d.soon); return; }
    if ('myoffx' in d) { S.intent = null; keep(); paint(); toast('Sharing is off for that trip.'); return; }
    if ('gconfirm' in d) { $('#d-seat').showModal(); return; }
    if ('gyes' in d) { $('#d-seat').close(); S.seat = true; keep(); paint(); toast('In this preview nothing is paid. Your seat shows as confirmed.'); return; }
    if ('gleave' in d) { S.share = ''; S.seat = false; keep(); toast('You left the group. Mariam and Jonas are told.'); go('sharing'); return; }
    if ('tseat' in d) { ask('Book one seat in the group tour?', 'Gobustan and the mud volcanoes, Sun 7 Feb. 45 AZN for your seat. Next you pay on the payment page. Free to cancel until 24 hours before.', function () { S.tour = 'seat'; keep(); paint(); toast('In this preview nothing is paid. Your seat shows as booked.'); }); return; }
    if ('tpriv' in d) { if (!old().ok) return; ev.preventDefault(); ev.stopPropagation(); S.tour = 'asked'; keep(); paint(); toast('Your request is sent to Aiko and Tomás.'); setTimeout(tyes, 5000); return; }
    if ('tgconfirm' in d) { ask('Confirm your place on the tour?', 'Sun 7 Feb, 09:30 from Baku. Your part is 52 AZN. Next you pay on the payment page. The tour is booked when all have paid.', function () { S.tour = 'paid'; keep(); paint(); toast('In this preview nothing is paid. Your place shows as confirmed.'); }); return; }
    if ('tleave' in d) { S.tour = ''; keep(); toast('You left the group. Aiko and Tomás are told.'); go('sharing'); return; }
    if ('kbtn' in d) { if (S.tix === 'asked') { ev.preventDefault(); ev.stopPropagation(); return; } if (S.tix === 'held') { ev.preventDefault(); ev.stopPropagation(); ask('Buy your ticket?', 'Mugham evening, Fri 5 Feb, 20:00. Seat 13 in row F, 25 AZN. Next you pay on the payment page.', function () { S.tix = 'paid'; keep(); paint(); toast('In this preview nothing is paid. Your ticket shows as bought.'); }); return; } if (!old().ok) return; ev.preventDefault(); ev.stopPropagation(); S.tix = 'asked'; keep(); paint(); toast('Your request is sent to Sofia and Jonas.'); setTimeout(kyes, 5000); return; }
    if ('askbtn' in d && S.share === 'asked') { ev.preventDefault(); return; }
  }, true);

  /* ---- forms ---- */
  D.addEventListener('submit', function (ev) {
    var f = ev.target, d = f.dataset; ev.preventDefault();
    if (d.cmf) { var c = scrub(f.comment.value.trim()); if (!c.text) { f.comment.focus(); return; } if (c.cut) toast('Numbers, emails and links are removed from comments.'); (S.cm[d.cmf] = S.cm[d.cmf] || []).push(c.text); keep(); f.reset(); paint(); return; }
    if (d.svr) { if (!f.reply.value.trim()) return; f.reset(); toast('Your reply is sent as a message.'); return; }
    if (d.dmf) { var m = f.message.value.trim(); if (!m) return; if ('strict' in d) { var s = scrub(m); if (s.cut) toast('Numbers, emails and links are removed until you both accept.'); m = s.text; } (S.sent[d.dmf] = S.sent[d.dmf] || []).push(m); keep(); f.reset(); paint(); if (d.dmf.indexOf('new-') === 0 && S.sent[d.dmf].length === 1) toast('Sent as a request.'); return; }
    if ('gchat' in d) { var g = scrub(f.message.value.trim()); if (!g.text) return; if (g.cut) toast('Numbers, emails and links are removed. The driver gets the addresses.'); S.gchat.push(g.text); keep(); f.reset(); paint(); return; }
    if (f.id === 'np-form') { var story = f.kind.value === 'story'; if (story) { S.story = true; keep(); toast('Your story is up for 24 hours.'); go('community'); return; } var cap = scrub(f.caption.value.trim()).text; if (!cap) { f.caption.focus(); toast('Write a line about the place.'); return; } S.posted = { cap: cap, place: f.place.value }; keep(); f.reset(); $('#np-thumbs').innerHTML = ''; toast('Your post is shared.'); go('community'); return; }
    if (f.id === 'hsrch') { var hv = f.q.value; go('discover'); setTimeout(function () { var s = D.getElementById('srch'); s.q.value = hv; s.requestSubmit(); }, 80); return; }
    if (f.id === 'srch') { var q = f.q.value.trim().toLowerCase(), n = 0; $$('#dgrid li').forEach(function (li) { var on = !q || li.textContent.toLowerCase().indexOf(q) > -1; li.hidden = !on; n += on; }); $('#dnone').hidden = n > 0; return; }
    if (f.classList.contains('chf')) { draft(f.id.slice(4)); D.getElementById('cho-' + f.id.slice(4)).scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); return; }
    if (f.id === 'shf') { var to = f.to.value, day = f.day.value, what = f.what.value; if (what === 'car' && to === 'Shahdag' && f.from.value === 'Baku' && day >= '2027-02-05' && day <= '2027-02-07') { if (!S.share) S.share = 'on'; keep(); toast('Sharing is on. Two travellers go your way.'); go('match-shahdag'); return; } if (what === 'tour' && to === 'Gobustan') { toast('Sharing is on. Three travellers go to Gobustan on Sun 7 Feb.'); go('match-tour'); return; } if (what === 'ticket' && to === 'Baku') { toast('Sharing is on. Two travellers want to go to the Mugham evening.'); go('match-ticket'); return; } S.intent = (what === 'car' ? f.from.value + ' to ' + to : (what === 'tour' ? 'A tour to ' : 'Tickets in ') + to) + ', ' + new Date((day || '2027-02-06') + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); keep(); paint(); toast('Sharing is on. We tell you when someone goes your way.'); $('#mys').scrollIntoView({ block: 'center' }); return; }
    if (f.id === 'askf') { if (!old().ok) { toast('One step first: check your identity.'); go('verify'); return; } var a = scrub(f.message.value); if (a.cut) toast('We removed a number, email or link from your message.'); S.share = 'asked'; keep(); f.reset(); go('match-shahdag'); setTimeout(yes, 6000); return; }
  });
  function ask(title, text, fn) { $('#t-go').textContent = title; $('#p-go').textContent = text; $('#b-go').onclick = function () { $('#d-go').close(); fn(); }; $('#d-go').showModal(); }
  function tyes() { if (S.tour !== 'asked') return; S.tour = 'group'; keep(); paint(); toast('Aiko and Tomás said yes. Your tour group is ready.'); }
  function kyes() { if (S.tix !== 'asked') return; S.tix = 'held'; keep(); paint(); toast('Sofia and Jonas said yes. Your seats are held for 15 minutes.'); }
  function yes() { if (S.share !== 'asked') return; S.share = 'group'; keep(); paint(); toast('Mariam and Jonas said yes. Your group to Shahdag is ready.'); }

  D.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.id === 'np-photos') { Array.prototype.slice.call(t.files, 0, 6).forEach(function (file) { var s = D.createElement('span'); s.className = 'ph'; var im = new Image(); im.alt = 'Your photo ' + file.name; im.src = URL.createObjectURL(file); s.appendChild(im); $('#np-thumbs').appendChild(s); }); return; }
    if (t.closest('.chf')) { var cf = t.closest('.chf'); if (!D.getElementById('cho-' + cf.id.slice(4)).hidden) draft(cf.id.slice(4)); return; }
    if (t.name === 'kind') { $$('[data-postonly]').forEach(function (x) { x.hidden = t.value === 'story'; }); D.getElementById('h-new-post').textContent = t.value === 'story' ? 'New story' : 'New post'; return; }
    if (t.name === 'what') { $$('[data-caronly]').forEach(function (x) { x.hidden = t.value !== 'car'; }); $('#sh-from').closest('.fv-control').hidden = t.value !== 'car'; return; }
  });
  D.addEventListener('keydown', function (ev) { if (!sv) return; if (ev.key === 'ArrowRight') step(1); if (ev.key === 'ArrowLeft') step(-1); if (ev.key === 'Escape') go('community'); });
  D.addEventListener('scroll', function (ev) { var u = ev.target; if (!u.parentNode || !u.parentNode.classList || !u.parentNode.classList.contains('pm')) return; var g = $('.glass.tr', u.parentNode); if (g) g.textContent = (Math.round(u.scrollLeft / u.clientWidth) + 1) + ' of ' + u.children.length; }, true);

  window.addEventListener('hashchange', paint);
  if (S.share === 'asked') setTimeout(yes, 3000); if (S.tour === 'asked') setTimeout(tyes, 3000); if (S.tix === 'asked') setTimeout(kyes, 3000);
  paint();
})();
