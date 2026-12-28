/*
 * Connects the approved admin panel to Farvay's server (ADR 0010).
 *
 * The panel keeps its look and steps. This script adds the real step where the design has it:
 *   - work email and a 6-number code      -> Better Auth email code
 *   - "Is it you?" / "Add this device"    -> passkey (face, fingerprint or screen lock); a code alone never opens it
 *   - "Get back in" with a backup code    -> /api/v1/admin/recover, then a new device
 *   - Your security: new backup codes, add a device, sign out everywhere else
 *   - the person's role and the team      -> /api/v1/admin/me and /api/v1/admin/staff; rules from the database
 * Every check is made again on the server; this script only follows what the server answers. The work pages
 * (requests, bookings, partners, money, content) still show the design's samples, keep nothing on the server,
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
    const want = (window.__farvayWant || '').replace(/^#/, '');
    window.__farvayWant = '';
    go(to || (want && !GATE.includes(viewOf('#' + want)) ? want : 'dashboard'));
  }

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
        n.textContent = 'Sample data: this page is not connected yet. Nothing here is real and nothing you do here is saved.';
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
