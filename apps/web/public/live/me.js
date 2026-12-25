/*
 * Signed in or not, on every traveller page: the header, the menu and the bottom bar show the person's initial and
 * lead to their account instead of "Sign in". The approved pages stay as they are (ADR 0004); this only swaps those
 * links. A small hint in localStorage (initial only) lets the page show the right state before the server answers,
 * so "Sign in" does not flash; the server's answer always wins.
 */
(() => {
  "use strict";
  const KEY = "farvay-me";
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "null");
    } catch {
      return null;
    }
  };
  const write = (v) => {
    try {
      if (v) localStorage.setItem(KEY, JSON.stringify(v));
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode */
    }
  };
  const onAccount = location.pathname === "/account";

  const css = document.createElement("style");
  css.textContent =
    '.fv-me-wait a[href="/account#sign-in"]{visibility:hidden}' +
    ".fv-av{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:50%;background:var(--ink,#0B1B3F);color:#fff;font:650 16px/1 var(--font-sans,system-ui)}" +
    ".bar:not(.solid) .fv-av{background:#fff;color:#0B1B3F}.fv-me-btn{padding:0 4px!important}" +
    ".fv-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}";
  document.head.append(css);

  let hint = read();
  if (hint && !onAccount) document.documentElement.classList.add("fv-me-wait");

  const kept = new Map();
  function paint(me) {
    if (onAccount) return; // the account page draws its own header
    for (const a of document.querySelectorAll(
      'a[href="/account#sign-in"], a[data-fv-me]',
    )) {
      if (!kept.has(a))
        kept.set(a, { html: a.innerHTML, href: a.getAttribute("href") });
      if (!me) {
        const k = kept.get(a);
        a.innerHTML = k.html;
        a.setAttribute("href", k.href);
        a.classList.remove("fv-me-btn");
        continue;
      }
      a.dataset.fvMe = "";
      a.setAttribute("href", "/account#account");
      if (a.classList.contains("fv-btn")) {
        a.classList.add("fv-me-btn");
        a.innerHTML =
          '<span class="fv-av" aria-hidden="true"></span><span class="fv-vh">Your account</span>';
        a.firstChild.textContent = me.initial;
      } else {
        const svg = a.querySelector("svg");
        a.textContent = "Your account";
        if (svg) a.prepend(svg);
      }
    }
    document.documentElement.classList.remove("fv-me-wait");
  }

  async function check() {
    let me = null;
    try {
      const r = await fetch("/api/auth/get-session", {
        credentials: "same-origin",
        cache: "no-store",
      });
      // Only a real answer changes what we show; a busy or failing server keeps what we knew.
      if (!r.ok) throw new Error(String(r.status));
      const s = await r.json();
      if (s && s.user && !s.user.isAnonymous)
        me = {
          initial: (
            (s.user.name || s.user.email || "?").trim()[0] || "?"
          ).toUpperCase(),
        };
    } catch {
      me = hint; // offline or busy: keep what we knew
    }
    write(me);
    if (JSON.stringify(me) !== JSON.stringify(hint) || !onAccount) paint(me);
    hint = me;
  }

  const start = () => {
    if (hint) paint(hint);
    check();
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
  // The account page signs in and out without leaving the page; other tabs follow through the storage event.
  if (onAccount) addEventListener("hashchange", check);
  addEventListener("farvay:me", check);
  addEventListener("storage", (e) => {
    if (e.key === KEY) paint((hint = read()));
  });
  addEventListener("pageshow", (e) => {
    if (e.persisted) check();
  });
})();
