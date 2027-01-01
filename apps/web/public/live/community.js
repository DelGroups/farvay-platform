/*
 * Connects the approved Community design to Ride2Room's API (ADR 0041).
 *
 * The server already made the feed, posts, stories and profiles from real data in the design's own markup, and told the
 * design's script what this traveller has liked, saved and followed (window.R2R_LIVE). The design's script keeps its
 * look and its small touches; this script sends each action to the server at the moment the design shows it:
 * like, save, follow, comment, a new post or story, deleting, "I have left", changing the profile, report and block.
 * Signing in happens in place, with an email code, when an action needs it.
 */
(() => {
  'use strict';
  const L = window.R2R_LIVE;
  if (!L) return;
  document.documentElement.dataset.live = 'on';
  const $ = (s, r) => (r || document).querySelector(s);
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const API = '/api/v1/community';

  function toast(text) {
    const box = $('#toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'fv-toast';
    t.setAttribute('role', 'status');
    t.innerHTML = '<span>' + esc(text) + '</span>';
    box.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }

  async function call(method, path, body, idem) {
    const headers = { Accept: 'application/json' };
    let data;
    if (body instanceof FormData) data = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      data = JSON.stringify(body);
    }
    if (idem) headers['Idempotency-Key'] = idem;
    const r = await fetch(path, { method, headers, body: data, credentials: 'same-origin' });
    let j = null;
    try {
      j = await r.json();
    } catch {
      j = null;
    }
    if (!r.ok) {
      const e = new Error((j && (j.error?.message || j.message)) || 'Something went wrong. Try again in a minute.');
      e.code = (j && (j.error?.code || j.code)) || String(r.status);
      throw e;
    }
    return j;
  }

  /** Reload on the same screen, so the server draws the new state. */
  function again(hash) {
    if (hash) history.replaceState(null, '', hash);
    location.reload();
  }

  /* ---------- signing in, in place ---------- */
  function dialog() {
    let d = $('#c-sign');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'c-sign';
    d.setAttribute('aria-labelledby', 'h-c-sign');
    d.style.cssText = 'max-width:420px;width:calc(100% - 32px);border:0;border-radius:20px;padding:28px;box-shadow:0 20px 60px rgba(14,29,54,.25)';
    d.innerHTML =
      '<form method="dialog" novalidate><h2 class="h2" id="h-c-sign">Sign in to join in</h2><p class="fv-help" data-c="say">Reading is open to everyone. To like, follow, comment or share, sign in with your email. We send a 6-digit code, no password.</p>' +
      '<div class="fv-control" style="margin-top:16px" data-c="e"><label class="fv-label" for="c-sign-email">Your email</label><input class="fv-input" id="c-sign-email" type="email" autocomplete="email" inputmode="email"></div>' +
      '<div class="fv-control" style="margin-top:16px" data-c="c" hidden><label class="fv-label" for="c-sign-code">The 6-digit code</label><input class="fv-input" id="c-sign-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></div>' +
      '<p class="fv-error" data-c="err" role="alert" hidden></p>' +
      '<div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap"><button class="fv-btn fv-btn--primary" value="ok" data-c="go">Send me a code</button>' +
      '<button class="fv-btn fv-btn--outline" value="cancel" formnovalidate>Not now</button></div></form>';
    document.body.append(d);
    let email = '';
    d.querySelector('form').addEventListener('submit', async (ev) => {
      if (ev.submitter && ev.submitter.value === 'cancel') return;
      ev.preventDefault();
      const err = d.querySelector('[data-c=err]');
      err.hidden = true;
      try {
        if (!email) {
          const v = d.querySelector('#c-sign-email').value.trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error('Write your email, like name@example.com.');
          await call('POST', '/api/auth/email-otp/send-verification-otp', { email: v, type: 'sign-in' });
          email = v;
          d.querySelector('[data-c=e]').hidden = true;
          d.querySelector('[data-c=c]').hidden = false;
          d.querySelector('[data-c=say]').textContent = 'We sent a code to ' + v + '. Type it here.';
          d.querySelector('[data-c=go]').textContent = 'Sign in';
          d.querySelector('#c-sign-code').focus();
          return;
        }
        const code = d.querySelector('#c-sign-code').value.trim();
        if (!/^\d{6}$/.test(code)) throw new Error('The code has 6 numbers.');
        await call('POST', '/api/auth/sign-in/email-otp', { email, otp: code });
        d.close();
        again();
      } catch (e) {
        err.textContent = e.code === 'INVALID_OTP' ? 'That code is not right. Look at the email again.' : e.message;
        err.hidden = false;
      }
    });
    return d;
  }
  function needSignIn() {
    if (L.signedIn) return false;
    const d = dialog();
    d.showModal();
    d.querySelector('#c-sign-email').focus();
    return true;
  }
  const failed = (e) => {
    if (e.code === 'sign_in_required' || e.code === 'email_sign_in_required') return needSignIn();
    if (e.code === 'name_required') {
      location.hash = '#me';
      toast('First tell us the name others should see.');
      return;
    }
    toast(e.message);
  };

  /* ---------- like, save, follow: the design shows it at once, the server keeps it ---------- */
  document.addEventListener(
    'click',
    (ev) => {
      const t = ev.target.closest('[data-like],[data-psave],[data-follow]');
      if (!t) return;
      if (needSignIn()) {
        ev.stopImmediatePropagation();
        ev.preventDefault();
        return;
      }
      // After the design's own handler has flipped aria-pressed, send what it shows now.
      setTimeout(() => {
        const on = t.getAttribute('aria-pressed') === 'true';
        let p;
        if (t.dataset.like) p = call(on ? 'PUT' : 'DELETE', `${API}/posts/${encodeURIComponent(t.dataset.like)}/like`);
        else if (t.dataset.psave) p = call(on ? 'PUT' : 'DELETE', `${API}/posts/${encodeURIComponent(t.dataset.psave)}/save`);
        else p = call(on ? 'PUT' : 'DELETE', `${API}/people/${encodeURIComponent(t.dataset.follow)}/follow`);
        p.catch(failed);
      }, 0);
    },
    true,
  );

  /* ---------- report and block ---------- */
  let ctx = null;
  document.addEventListener(
    'click',
    (ev) => {
      const m = ev.target.closest('[data-more]');
      if (m) {
        ctx = { kind: m.dataset.kind, id: m.dataset.id || '', person: m.dataset.person || '' };
        return;
      }
      const b = ev.target.closest('#d-more [data-do=block]');
      if (b && ctx && ctx.person) {
        if (needSignIn()) {
          ev.stopImmediatePropagation();
          return;
        }
        // Their posts and stories leave this page once the block is kept.
        call('PUT', `${API}/people/${encodeURIComponent(ctx.person)}/block`)
          .then(() => setTimeout(() => again('#community'), 1200))
          .catch(failed);
      }
      const r = ev.target.closest('#d-more [data-do=report]');
      if (r && needSignIn()) ev.stopImmediatePropagation();
    },
    true,
  );
  const KINDS = { post: 'post', story: 'story', comment: 'comment', profile: 'profile' };
  const REASONS = [
    'Spam or an advert',
    'False or misleading',
    'Rude or hateful',
    'Asks for contact details or payment outside Ride2Room',
    'Unsafe behaviour on a shared ride',
    'A photo of me or someone else without consent',
    'Something else',
  ];

  /* ---------- forms ---------- */
  document.addEventListener(
    'submit',
    async (ev) => {
      const f = ev.target;
      if (f.id === 'report-form') {
        // The design checks the choice, closes the sheet and thanks; the report itself goes to our team here.
        const why = f.why && f.why.value;
        if (!why || !ctx) return;
        const kind = KINDS[ctx.kind];
        const id = kind === 'profile' ? ctx.person || ctx.id : ctx.id;
        if (!kind || !id) return;
        const block = $('#rp-block');
        const alsoBlock = Boolean(block && block.checked && !block.closest('label').hidden && ctx.person);
        call('POST', `${API}/reports`, { kind, id, reason: REASONS[+why] || 'Something else', note: (f.more && f.more.value) || '', alsoBlock }, key())
          .then(() => alsoBlock && setTimeout(() => again('#community'), 1500))
          .catch(failed);
        return;
      }
      if (f.matches('[data-cmf]')) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (needSignIn()) return;
        const input = f.querySelector('input');
        const text = input.value.trim();
        if (!text) return;
        const id = f.dataset.cmf;
        try {
          const j = await call('POST', `${API}/posts/${encodeURIComponent(id)}/comments`, { text }, key());
          input.value = '';
          const ul = document.querySelector(`[data-cms="${CSS.escape(id)}"]`);
          if (ul) {
            const c = j.comment;
            ul.insertAdjacentHTML(
              'beforeend',
              `<li data-cm="${esc(c.id)}"><span><span class="fv-avatar fv-avatar--sm" data-c="${c.author.colour}" aria-hidden="true">${esc(c.author.initials)}</span></span><div><p><a href="#me"><b>${esc(c.author.name)}</b></a> ${esc(c.text)}</p><small>Just now</small></div><button class="dots" type="button" data-cmdel="${esc(c.id)}" aria-label="Delete this comment"><svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18"/></svg></button></li>`,
            );
            const none = ul.parentNode.querySelector('[data-nocm]');
            if (none) none.hidden = true;
          }
          document.querySelectorAll(`[data-cmn="${CSS.escape(id)}"]`).forEach((n) => (n.textContent = String(+n.textContent + 1)));
          if (j.removed) toast('Phone numbers, emails and links were removed from your comment.');
        } catch (e) {
          failed(e);
        }
        return;
      }
      if (f.id === 'np-form') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (needSignIn()) return;
        const err = $('#np-err');
        const say = (t) => {
          if (err) {
            err.textContent = t;
            err.hidden = !t;
          } else if (t) toast(t);
        };
        say('');
        const story = f.kind.value === 'story';
        const files = [...($('#np-photos').files || [])].slice(0, 6);
        if (story && !files.length) return say('A story needs at least one photo.');
        if (!story && !files.length && !f.caption.value.trim()) return say('Add a photo or write a line about the place.');
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Sharing…';
        try {
          const fd = new FormData();
          fd.set('kind', story ? 'story' : 'post');
          fd.set('caption', story ? '' : f.caption.value);
          fd.set('place', f.place.value);
          fd.set('audience', f.audience.value);
          fd.set('showAfterLeaving', f.late && f.late.checked ? 'true' : 'false');
          if (f.plan && f.plan.value) fd.set('tripId', f.plan.value);
          // Vercel takes at most 4.5 MB in one request: all photos together stay under 4 MB, smaller and lighter if needed.
          const per = Math.max(900, Math.min(1600, Math.floor(1600 * Math.sqrt(3 / Math.max(files.length, 1)))));
          const blobs = [];
          for (const file of files) blobs.push(await smaller(file, per, 0.86));
          if (blobs.reduce((t, b) => t + b.size, 0) > 4e6) for (let i = 0; i < blobs.length; i++) blobs[i] = await smaller(files[i], 900, 0.72);
          for (const b of blobs) fd.append('photos', b, 'photo.jpg');
          const j = await call('POST', `${API}/posts`, fd, key());
          if (j.removed) sessionStorage.setItem('r2r-c-toast', 'Phone numbers, emails and links were removed from your words.');
          again(story ? '#community' : '#post-' + j.post.id);
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Share';
          if (e.code === 'sign_in_required') return needSignIn();
          say(e.message);
        }
        return;
      }
      if (f.id === 'pf-form' || f.id === 'join-form') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (needSignIn()) return;
        const body = { name: f.name.value };
        if (f.id === 'pf-form') Object.assign(body, { home: f.home.value, languages: f.languages.value, about: f.about.value });
        try {
          await call('PATCH', `${API}/me`, body);
          again('#me');
        } catch (e) {
          failed(e);
        }
      }
    },
    true,
  );

  /** A phone photo made smaller before it is sent (at most 1600 px, JPEG): faster, and under the size the server takes. */
  async function smaller(file, px = 1600, q = 0.86) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, px / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
      return blob || file;
    } catch {
      return file;
    }
  }

  /* ---------- deleting, and "I have left" ---------- */
  document.addEventListener(
    'click',
    async (ev) => {
      const t = ev.target.closest('[data-cmdel],[data-postdel],[data-delstory],[data-shownow]');
      if (!t) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (needSignIn()) return;
      try {
        if (t.dataset.cmdel) {
          await call('DELETE', `${API}/comments/${encodeURIComponent(t.dataset.cmdel)}`);
          const li = t.closest('li');
          const ul = li && li.parentNode;
          if (li) li.remove();
          const id = ul && ul.dataset.cms;
          if (id) document.querySelectorAll(`[data-cmn="${CSS.escape(id)}"]`).forEach((n) => (n.textContent = String(Math.max(0, +n.textContent - 1))));
          toast('Comment deleted.');
          return;
        }
        if (t.dataset.shownow) {
          await call('POST', `${API}/posts/${encodeURIComponent(t.dataset.shownow)}/show`);
          again();
          return;
        }
        // Deleting a post or story: a second tap makes sure.
        if (!t.dataset.sure) {
          t.dataset.sure = '1';
          t.dataset.was = t.textContent;
          t.textContent = 'Tap again to delete for good';
          setTimeout(() => {
            if (t.isConnected) {
              delete t.dataset.sure;
              t.textContent = t.dataset.was;
            }
          }, 5000);
          return;
        }
        await call('DELETE', `${API}/posts/${encodeURIComponent(t.dataset.postdel || t.dataset.delstory)}`);
        again(t.dataset.postdel ? '#me' : '#community');
      } catch (e) {
        failed(e);
      }
    },
    true,
  );

  /* ---------- messages (part 2): send, accept or delete a request, and new messages while a conversation is open ---------- */
  function bubbleHtml(m, chat) {
    if (!m.text) return '';
    if (m.mine) return `<div class="fv-msg fv-msg--user" data-m="${esc(m.id)}"><div class="fv-msg__body">${esc(m.text)}</div></div>`;
    const av = chat.closest('.col')?.querySelector('.chh .fv-avatar');
    const small = av ? av.outerHTML.replace('class="fv-avatar ', 'class="fv-avatar fv-avatar--sm ') : '';
    return `<div class="fv-msg" data-m="${esc(m.id)}">${small}<div class="fv-msg__body">${esc(m.text)}</div></div>`;
  }
  function addMessages(chat, list) {
    for (const m of list) {
      if (chat.querySelector(`[data-m="${CSS.escape(m.id)}"]`)) continue;
      chat.insertAdjacentHTML('beforeend', bubbleHtml(m, chat));
    }
  }
  document.addEventListener(
    'submit',
    async (ev) => {
      const f = ev.target;
      if (!f.matches || !f.matches('[data-dmf]')) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (needSignIn()) return;
      const input = f.querySelector('input');
      const text = input.value.trim();
      if (!text) return;
      const chat = document.getElementById('dm-' + f.dataset.dmf);
      try {
        const thread = f.dataset.lthread;
        const j = thread
          ? await call('POST', `${API}/threads/${encodeURIComponent(thread)}/messages`, { text }, key())
          : await call('POST', `${API}/threads`, { to: f.dataset.lto, text }, key());
        input.value = '';
        if (!thread && j.thread) {
          // The first message: the conversation exists now, and may be a request.
          f.dataset.lthread = j.thread.id;
          if (chat) chat.dataset.lthread = j.thread.id;
          if (f.hasAttribute('data-strict')) toast('Sent as a request.');
        }
        if (j.removed) toast('Numbers, emails and links are removed until you both accept.');
        if (chat) addMessages(chat, [j.message]);
      } catch (e) {
        failed(e);
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    async (ev) => {
      const y = ev.target.closest('[data-lyes],[data-lno]');
      if (!y) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      try {
        if (y.dataset.lyes) {
          await call('POST', `${API}/threads/${encodeURIComponent(y.dataset.lyes)}/accept`);
          again(location.hash);
        } else {
          await call('DELETE', `${API}/threads/${encodeURIComponent(y.dataset.lno)}`);
          sessionStorage.setItem('r2r-c-toast', 'Deleted. They are not told.');
          again('#messages');
        }
      } catch (e) {
        failed(e);
      }
    },
    true,
  );
  // While a conversation is on screen, new messages arrive every few seconds (the API's ?after=).
  let polling = false;
  setInterval(async () => {
    if (polling || document.hidden || !L.member) return;
    const m = location.hash.match(/^#chat-([a-z0-9]+)$/);
    const chat = m && document.getElementById('dm-' + m[1]);
    const thread = chat && chat.dataset.lthread;
    if (!thread) return;
    polling = true;
    try {
      const last = [...chat.querySelectorAll('[data-m]')].pop();
      const q = last ? `?after=${encodeURIComponent(last.dataset.m)}` : '';
      const j = await call('GET', `${API}/threads/${encodeURIComponent(thread)}${q}`);
      addMessages(chat, j.messages);
    } catch {
      /* try again at the next tick */
    }
    polling = false;
  }, 4000);
  // Opening Activity: what is there now is no longer new.
  const seen = () => {
    if (location.hash === '#activity' && L.member && document.querySelector('#activity [data-new]')) call('POST', `${API}/activity/seen`).catch(() => {});
  };
  addEventListener('hashchange', seen);
  seen();

  /* ---------- a message left for after the reload ---------- */
  const note = sessionStorage.getItem('r2r-c-toast');
  if (note) {
    sessionStorage.removeItem('r2r-c-toast');
    setTimeout(() => toast(note), 300);
  }

  /* ---- Chista builds a trip from a post: the server works out the draft (GET posts/{id}/plan) ---- */
  const chMods = {};
  async function chDraft(id) {
    const f = document.getElementById('chf-' + id);
    const out = document.getElementById('cho-' + id);
    if (!f || !out) return;
    const m = /^(\d)a(\d)k$/.exec(f.people.value) || [0, 2, 0];
    const mods = chMods[id] || (chMods[id] = {});
    const q = new URLSearchParams({ day: f.day.value, adults: m[1], kids: m[2], nights: f.nights.value });
    for (const k of ['cheaper', 'extra', 'share']) if (mods[k]) q.set(k, '1');
    let d;
    try {
      const r = await fetch(`${API}/posts/${encodeURIComponent(id)}/plan?${q}`, { headers: { accept: 'application/json' } });
      d = await r.json();
      if (!r.ok) throw new Error((d.error && d.error.message) || 'Chista could not build this trip.');
    } catch (e) {
      toast(e.message || 'Chista could not build this trip. Try again.');
      return;
    }
    $('[data-chway]', out).innerHTML = d.towns.map((x) => '<li>' + esc(x) + '</li>').join('');
    $('[data-chrows]', out).innerHTML = d.rows.map((r) => `<li><span>${esc(r.what)}<small>${esc(r.detail)}</small></span><span class="num">${esc(r.amount)} AZN</span></li>`).join('');
    $('[data-chtot]', out).textContent = d.total + ' AZN';
    $('[data-chper]', out).textContent = 'About ' + d.perPerson + ' AZN a person. Today’s prices, so it can change until drivers and hotels answer.';
    $('[data-chsay]', out).textContent = d.say;
    $('[data-chopen]', out).href = d.planUrl;
    out.querySelectorAll('[data-lchmod]').forEach((b) => b.setAttribute('aria-pressed', String(!!mods[b.dataset.lchmod])));
    const wasHidden = out.hidden;
    out.hidden = false;
    const go = $('[data-chgo]', f);
    if (go) go.hidden = true;
    if (wasHidden) out.scrollIntoView({ block: 'start' });
  }
  document.addEventListener(
    'submit',
    (ev) => {
      const f = ev.target.closest && ev.target.closest('[data-lchf]');
      if (!f) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      chDraft(f.dataset.lchf);
    },
    true,
  );
  document.addEventListener(
    'change',
    (ev) => {
      const f = ev.target.closest && ev.target.closest('[data-lchf]');
      if (!f) return;
      ev.stopImmediatePropagation();
      if (!document.getElementById('cho-' + f.dataset.lchf).hidden) chDraft(f.dataset.lchf);
    },
    true,
  );
  document.addEventListener(
    'click',
    (ev) => {
      const b = ev.target.closest && ev.target.closest('[data-lchmod]');
      if (!b) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const id = b.closest('[data-lchista]').dataset.lchista;
      const mods = chMods[id] || (chMods[id] = {});
      mods[b.dataset.lchmod] = !mods[b.dataset.lchmod];
      chDraft(id);
    },
    true,
  );

  /* ---- Trip sharing (part 4): the form, requests, answers, the group and its chat ---- */
  const cap = (ev) => {
    ev.preventDefault();
    ev.stopImmediatePropagation();
  };
  document.addEventListener(
    'click',
    async (ev) => {
      const t = ev.target.closest('[data-lstep],[data-lshoff],[data-lshyes],[data-lshno],[data-lsay],[data-lgleave],[data-lgask],[data-lgpick],[data-lgpay]');
      if (!t) return;
      cap(ev);
      const d = t.dataset;
      if (d.lstep) {
        const box = t.closest('.cnt');
        const inp = box.querySelector('input[type=hidden]');
        const v = Math.max(+inp.dataset.min, Math.min(+inp.dataset.max, +inp.value + +d.lstep));
        inp.value = String(v);
        box.querySelector('output').textContent = String(v);
        look(t.closest('form'));
        return;
      }
      if (d.lsay) {
        const ta = t.closest('form').querySelector('textarea');
        ta.value = (ta.value ? ta.value + ' ' : '') + t.textContent;
        ta.focus();
        return;
      }
      try {
        if (d.lshoff) {
          await call('DELETE', `${API}/sharing/${encodeURIComponent(d.lshoff)}`);
          sessionStorage.setItem('r2r-c-toast', 'Sharing is off for that trip.');
          return again('#sharing');
        }
        if (d.lshyes || d.lshno) {
          const r = await call('POST', `${API}/sharing/asks/${encodeURIComponent(d.lshyes || d.lshno)}/answer`, { yes: Boolean(d.lshyes) });
          sessionStorage.setItem('r2r-c-toast', d.lshno ? 'You said no. They are not told who said it.' : r.status === 'yes' ? 'Everyone said yes. The group is open.' : 'You said yes. We wait for the others.');
          return again('#sharing');
        }
        if (d.lgask) {
          t.disabled = true;
          await call('POST', `${API}/sharing/groups/${encodeURIComponent(d.lgask)}/drivers`);
          sessionStorage.setItem('r2r-c-toast', 'Our drivers are asked. Offers show here as they come.');
          return again(`#group-${d.lgask}`);
        }
        if (d.lgpick) {
          t.disabled = true;
          await call('POST', `${API}/sharing/groups/${encodeURIComponent(d.lg)}/pick`, { offer: d.lgpick });
          sessionStorage.setItem('r2r-c-toast', 'Chosen. Each of you now pays your own part.');
          return again(`#group-${d.lg}`);
        }
        if (d.lgpay) {
          t.disabled = true;
          const r = await call('POST', `${API}/sharing/groups/${encodeURIComponent(d.lgpay)}/pay`);
          if (r.continueUrl) location.assign(r.continueUrl);
          else again(`#group-${d.lgpay}`);
          return;
        }
        if (d.lgleave) {
          await call('DELETE', `${API}/sharing/groups/${encodeURIComponent(d.lgleave)}`);
          sessionStorage.setItem('r2r-c-toast', 'You left the group. Sharing stays on for your trip.');
          return again('#sharing');
        }
      } catch (e) {
        t.disabled = false;
        failed(e);
      }
    },
    true,
  );

  /** Under the form: how many share that road that day, and the estimate, before anything is sent. */
  let lookTimer = 0;
  function look(f) {
    if (!f || !f.matches('[data-lshf]')) return;
    clearTimeout(lookTimer);
    lookTimer = setTimeout(async () => {
      const out = f.querySelector('[data-lshlook]');
      try {
        const q = new URLSearchParams({ from: f.from.value, to: f.to.value, day: f.day.value, people: f.people.value });
        const r = await call('GET', `${API}/sharing/find?${q}`);
        const e = r.estimate;
        out.textContent = r.travellers
          ? `${r.travellers} ${r.travellers === 1 ? 'traveller shares' : 'travellers share'} this road that day. Together about ${e.part} AZN for you, in place of ${e.alone} AZN alone.`
          : e
            ? `Nobody shares this road that day yet. Alone, a car is about ${e.alone} AZN.`
            : '';
      } catch {
        out.textContent = '';
      }
    }, 250);
  }
  document.addEventListener(
    'change',
    (ev) => {
      const f = ev.target.closest && ev.target.closest('[data-lshf]');
      if (!f) return;
      ev.stopImmediatePropagation();
      look(f);
    },
    true,
  );
  const shf = document.querySelector('[data-lshf]');
  if (shf) look(shf);

  document.addEventListener(
    'submit',
    async (ev) => {
      const f = ev.target.closest && ev.target.closest('[data-lshf],[data-lshask],[data-lverify],[data-lgchat]');
      if (!f) return;
      cap(ev);
      if (needSignIn()) return;
      try {
        if (f.matches('[data-lshf]')) {
          const r = await call(
            'POST',
            `${API}/sharing`,
            {
              from: f.from.value,
              to: f.to.value,
              day: f.day.value,
              flexible: f.flexible.value === '1',
              people: +f.people.value,
              bags: { small: +f.small.value, medium: +f.medium.value, large: +f.large.value },
              area: f.area.value,
              leaveFrom: f.leaveFrom.value,
              leaveTo: f.leaveTo.value,
              language: f.language.value || null,
            },
            key(),
          );
          sessionStorage.setItem('r2r-c-toast', 'Sharing is on. We tell you when someone goes your way.');
          return again(`#match-${r.sharing.id}`);
        }
        if (f.matches('[data-lshask]')) {
          const r = await call('POST', `${API}/sharing/${encodeURIComponent(f.dataset.lshask)}/asks`, { target: f.dataset.ltarget, area: f.area.value, message: f.message.value }, key());
          sessionStorage.setItem(
            'r2r-c-toast',
            r.sample ? 'Sample travellers say yes at once in this preview. Your group is open.' : r.removed ? 'Sent. Phone numbers, emails and links were removed.' : 'Sent. They have 24 hours to answer.',
          );
          return again(r.ask.status === 'yes' ? '#sharing' : `#match-${f.dataset.lshask}`);
        }
        if (f.matches('[data-lverify]')) {
          if (!f.adult.checked) return toast('Tick the box to confirm you are 18 or older.');
          await call('POST', `${API}/me/identity`, { adult: true });
          sessionStorage.setItem('r2r-c-toast', 'Done. You can ask to share now.');
          return again('#sharing');
        }
        if (f.matches('[data-lgchat]')) {
          const inp = f.message;
          if (!inp.value.trim()) return;
          const r = await call('POST', `${API}/sharing/groups/${encodeURIComponent(f.dataset.lgchat)}/messages`, { text: inp.value }, key());
          inp.value = '';
          if (r.removed) toast('Phone numbers, emails and links were removed.');
          await gpoll(f.dataset.lgchat);
        }
      } catch (e) {
        failed(e);
      }
    },
    true,
  );

  /** The open group's chat asks for newer lines every 4 seconds while the page is visible. */
  async function gpoll(id) {
    const box = document.querySelector(`[data-lgroup="${CSS.escape(id)}"]`);
    if (!box) return;
    const last = [...box.querySelectorAll('[data-m]')].pop();
    try {
      const g = await call('GET', `${API}/sharing/groups/${encodeURIComponent(id)}${last ? `?after=${encodeURIComponent(last.dataset.m)}` : ''}`);
      // Booking moved on (offers came, someone paid, booked): show the new state unless something is being typed.
      const state = `${g.status}:${g.offers.length}:${g.parts.filter((p) => p.status !== 'due').length}`;
      const typing = document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) && document.activeElement.value;
      if (box.dataset.lgstate && box.dataset.lgstate !== state && !typing) return again(location.hash);
      if (g.messages.length) box.querySelector('.sys')?.remove();
      for (const m of g.messages) {
        if (box.querySelector(`[data-m="${CSS.escape(m.id)}"]`)) continue;
        const el = document.createElement('div');
        el.className = 'fv-msg' + (m.mine ? ' fv-msg--user' : '');
        el.dataset.m = m.id;
        el.innerHTML = (m.mine ? '' : `<span class="fv-avatar fv-avatar--sm" data-c="${esc(m.by.colour)}" aria-hidden="true">${esc(m.by.initials)}</span>`) + `<div class="fv-msg__body">${esc(m.text)}</div>`;
        box.append(el);
      }
    } catch {
      /* the next tick tries again */
    }
  }
  setInterval(() => {
    if (document.hidden) return;
    const m = /^#group-(.+)$/.exec(location.hash);
    if (m) gpoll(decodeURIComponent(m[1]));
  }, 4000);
})();
