/*
 * Connects the approved account page (sign in, sign up, account, trips) to Ride2Room's server (ADR 0006).
 *
 * The page keeps its look, motion and steps. This script adds the real step where the design has it:
 *   - email, then the 6-number code              -> Better Auth email code (a new email asks for a name and country)
 *   - Google, Apple                               -> the real Google or Apple window, once their keys are set
 *   - the account                                 -> the real name, email, country and sign-in ways
 *   - My trips                                    -> the traveller's real transfers and hotel stays
 *   - Sign out, Delete account, Get a copy        -> done on the server (a copy downloads as a file)
 *   - Something is wrong                         -> a real support case about one of the traveller's own bookings
 * The rest of the account (travellers, notifications, Chista's memory, reviews) is still the
 * design's sample and keeps nothing on the server yet.
 *
 * It runs after the design's script and uses its globals: S, L, ACT, all, go, route, panel, signed, back15, bad, ok,
 * toast, trip, tab, mail, after. live/account-start.js ran before the design and removed the sample traveller.
 */
(() => {
  "use strict";
  if (
    typeof S === "undefined" ||
    typeof ACT === "undefined" ||
    typeof L === "undefined"
  )
    return;
  document.documentElement.dataset.live = "on";
  // The design's sample person shows prices in EUR; every other page starts in AZN, and so does this one.
  S.cur = "AZN";
  document.querySelectorAll("[data-cur]").forEach((i) => (i.value = "AZN"));

  async function call(method, path, body) {
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const r = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
    let j = null;
    try {
      j = await r.json();
    } catch {
      j = null;
    }
    if (!r.ok) {
      const e = new Error(
        (j && (j.error?.message || j.message)) ||
          "Something went wrong. Try again in a minute.",
      );
      e.code = (j && (j.error?.code || j.code)) || String(r.status);
      e.status = r.status;
      throw e;
    }
    return j;
  }

  let ways = { google: false, apple: false, passkey: false };
  let data = null; // the real trips, once loaded
  let me = null;

  /* ---------- who is signed in ---------- */
  function wear(m) {
    me = m;
    confirmApplication();
    S.in = true;
    S.name = m.name || "";
    S.email = m.email || "";
    S.land = m.country || S.land || "";
    S.google = Boolean(m.signInWith && m.signInWith.google);
    S.show = S.name
      ? S.name.split(" ")[0] +
        (S.name.split(" ")[1] ? " " + S.name.split(" ")[1][0] + "." : "")
      : "";
  }
  async function load() {
    try {
      const s = await call("GET", "/api/auth/get-session");
      if (!s || !s.user || s.user.isAnonymous) return false;
      const r = await call("GET", "/api/v1/me");
      if (r.me.guest) return false;
      wear(r.me);
      return true;
    } catch {
      return false;
    }
  }
  async function loadTrips() {
    try {
      data = await call("GET", "/api/v1/me/trips");
      reviewables();
      dispatchEvent(new Event("farvay:live-trips"));
    } catch {
      data = { requests: [], upcoming: [], past: [], cancelled: [] };
    }
    all();
  }

  /* ---------- My trips: the real ones ---------- */
  // Sample hotel photos, the same ones the hotel page shows for each hotel.
  const PH = {
    fountain: "14025032",
    "fig-tree": "15692774",
    harbour: "35857662",
    lantern: "40665020",
    acacia: "33753444",
    boulevard: "33389169",
    "white-quay": "41481314",
    "stone-gate": "31467541",
    gallery: "6434587",
    "north-wind": "31609726",
    pier: "14746040",
    caravan: "28054852",
    "new-harbour": "6466290",
  };
  const day = (s) =>
    new Date(s + "T00:00Z").toLocaleString("en-GB", {
      timeZone: "UTC",
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  const STATE = {
    held: "Waiting for payment",
    paid: "Booked and paid",
    completed: "Done",
    awaiting_payment: "Waiting for payment",
    waiting_hotel: "The hotel answers within 30 minutes",
    confirmed: "Booked",
    cancelled: "Cancelled",
    declined: "The hotel had no room, nothing was taken",
    expired: "Not booked in time",
    asking: "Waiting for tour companies' offers",
    withdrawn: "Request taken back",
  };
  function view(t) {
    const hotel = t.kind === "hotel";
    const id = hotel ? t.links.page.split("#hotel-")[1] || "" : "";
    const [d, ...rest] = t.when.split(", ");
    return {
      t: t.title,
      w: [day(d), ...rest].join(", "),
      st: `${STATE[t.status] || t.status}, ${t.total} ${t.currency}. Booking ${t.ref}`,
      // trip() puts pictures under this page's p/ folder; hotel photos live with the hotel page.
      im: hotel
        ? PH[id]
          ? `../../hotels/p/h-${PH[id]}-s`
          : "h-14025032-s"
        : "th-sedan",
      u: t.links.page,
    };
  }
  const count = () =>
    data
      ? {
          requests: data.requests.length,
          upcoming: data.upcoming.length,
          past: data.past.length,
          cancelled: data.cancelled.length,
        }
      : null;
  const sampleTabs = L.tabs,
    sampleList = L.triplist,
    sampleSoon = L.soon37,
    sampleOffl = L.offl;
  L.tabs = () => {
    const c =
      count() ||
      (S.in ? { requests: 0, upcoming: 0, past: 0, cancelled: 0 } : null);
    if (!c) return sampleTabs();
    return Object.keys(c)
      .map(
        (k) =>
          `<a href="#trips--${k}"${k === tab ? ' aria-current="page"' : ""}>${k[0].toUpperCase() + k.slice(1)}<span class="fv-count">${c[k]}</span></a>`,
      )
      .join("");
  };
  L.triplist = () => {
    if (!data)
      return '<div class="none"><h3>Loading your trips</h3><p>One moment.</p></div>';
    if (tab === "requests")
      return data.requests.length
        ? data.requests
            .map((r) =>
              trip({
                t: r.title,
                w: day(r.date),
                st: `Waiting for offers. Request ${r.ref}`,
                im: "th-sedan",
                u: r.links.plan || `/baku/transfers?request=${encodeURIComponent(r.id)}`,
              }),
            )
            .join("")
        : '<div class="none"><h3>Nothing here</h3><p>When you ask drivers for a price, the request shows up here.</p></div>';
    const l = data[tab] || [];
    return l.length
      ? l.map((t) => trip(view(t), tab === "past" ? rateButton(t) : "")).join("")
      : `<div class="none"><h3>Nothing here</h3><p>${tab === "upcoming" ? "Your next trip shows up here once you book it." : tab === "past" ? "Trips you have made show up here." : "You have not cancelled anything."}</p></div>`;
  };
  /* ---------- a review after a tour or a hotel stay (ADR 0045) ---------- */
  // The approved review page (W29) is for hotels and visits. A past tour or stay with a company on Ride2Room joins the
  // design's list of past trips, so #review-<id> opens that page; sending it writes the review once on the server.
  const TOUR_GOOD = ["Good guide", "On time", "Comfortable car", "Good stops", "Worth the price", "Good English"];
  function reviewables() {
    if (typeof PAST === "undefined") return;
    for (const t of data.past || []) {
      if (!t.review || (t.kind !== "hotel" && t.kind !== "tour")) continue;
      const v = view(t);
      const row = { id: t.id, k: t.kind === "hotel" ? "Hotel" : "Tour", t: v.t, w: v.w, st: v.st, im: v.im, rv: 1, live: t };
      const i = PAST.findIndex((x) => x.id === t.id);
      if (i >= 0) PAST[i] = row;
      else PAST.push(row);
      if (t.review === "done" && !S.done.includes(t.id)) S.done.push(t.id);
    }
    if (/^#review-/.test(location.hash)) route();
  }
  function rateButton(t) {
    if (t.kind !== "hotel" && t.kind !== "tour") return "";
    if (t.review === "done" || S.done.includes(t.id)) return '<p class="fv-help">Reviewed, thank you</p>';
    if (t.review !== "can") return "";
    return `<a class="fv-btn fv-btn--sm fv-btn--secondary" href="#review-${t.id}" aria-label="Review ${t.title.replace(/[&<>"']/g, "")}">Write a review</a>`;
  }
  const liveRev = () => {
    const r = typeof rid !== "undefined" && PAST.find((x) => x.id === rid);
    return r && r.live ? r.live : null;
  };
  const designGood = L.good29;
  L.good29 = function () {
    const t = liveRev();
    if (!t || t.kind !== "tour") return designGood.call(this);
    return TOUR_GOOD.map((g) => `<label class="ch"><input type="checkbox"><span>${g}</span></label>`).join("");
  };
  const designT = T;
  // eslint-disable-next-line no-global-assign
  T = function (...a) {
    const out = designT.apply(this, a);
    const t = liveRev();
    if (t && t.kind === "tour") out.revq = "How was the tour?";
    return out;
  };
  document.addEventListener(
    "submit",
    async (e) => {
      if (e.target.id !== "f29") return;
      const t = liveRev();
      if (!t) return; // the design's own sample
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!S.stars) {
        $("#e-star").textContent = "Choose the stars first.";
        $("#e-star").hidden = false;
        return $("[name=star]").focus();
      }
      const tags = [...document.querySelectorAll('#f29 [data-l="good29"] input:checked')].map((i) => i.nextElementSibling.textContent);
      const btn = e.target.querySelector("[type=submit]");
      btn.disabled = true;
      try {
        await fetch(t.reviewLink, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": `rev-${t.id}-${S.stars}` },
          body: JSON.stringify({ stars: S.stars, tags, text: $("#r-text").value.trim() }),
        }).then(async (r) => {
          if (r.ok) return;
          const j = await r.json().catch(() => null);
          if (j && j.error && j.error.code === "already_reviewed") return;
          throw new Error((j && j.error && j.error.message) || "Something went wrong. Try again in a minute.");
        });
        t.review = "done";
        S.done.push(t.id);
        S.stars = 0;
        $("#r-text").value = "";
        go("trips--past");
        toast("Thank you. Your review helps the next traveller");
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
      }
    },
    true,
  );

  L.soon37 = () => {
    if (!data) return "";
    const t = data.upcoming[0];
    return t && S.in
      ? `<p>Your next one: <b>${t.title.replace(/[<>&]/g, "")}</b>, ${day(t.date)}</p><div><a class="fv-btn fv-btn--sm fv-btn--outline" href="#trips">See it</a></div>`
      : "";
  };
  L.offl = () =>
    data ? data.upcoming.map((t) => trip(view(t))).join("") : sampleOffl();
  void sampleList;
  void sampleSoon;

  /* ---------- "Partner with us" ---------- */
  // The design checks the form and shows the thank-you page; then the application is really sent. Staff cannot approve
  // it until the owner of that email says "yes, I applied". Signing in proves the email is theirs, not that they applied
  // (anyone can type an email into the form), so after sign-in we ask, one application at a time, with the company
  // name shown as text. "Not me" closes the application for good.
  const SERVICE = { car: "transfer", room: "hotel", tick: "ticket" };
  const NAMES = { transfer: "cars with a driver", hotel: "hotel rooms", ticket: "tickets" };
  const text = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let asking = false;
  async function confirmApplication() {
    if (asking || typeof box !== "function") return;
    let list = [];
    try {
      list = (await call("GET", "/api/v1/partner-applications/mine")).applications;
    } catch {
      return;
    }
    const a = list[0];
    if (!a) return;
    asking = true;
    const dlg = document.querySelector("#dask");
    let answered = false;
    // "Not me" is the dialog's second button; closing it any other way just asks again next time.
    const notMe = async (e) => {
      if (!e.target.closest("[data-x]") || answered) return;
      answered = true;
      try {
        await call("POST", `/api/v1/partner-applications/${encodeURIComponent(a.id)}/not-mine`);
        toast("Thank you. That application is closed and nobody can use it");
      } catch (err) {
        toast(err.message);
      }
    };
    dlg.addEventListener("click", notMe, true);
    dlg.addEventListener(
      "close",
      () => {
        dlg.removeEventListener("click", notMe, true);
        asking = false;
      },
      { once: true },
    );
    box({
      t: "Did you apply to work with Ride2Room?",
      p: `Someone sent an application to offer ${text(NAMES[a.service] || a.service)} with your email. Only say yes if it was you.`,
      sum: [
        ["Company", text(a.company)],
        ["Sent", text(new Date(a.sentAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))],
      ],
      yes: "Yes, it was me",
      no: "Not me",
      async do() {
        answered = true;
        try {
          await call("POST", `/api/v1/partner-applications/${encodeURIComponent(a.id)}/confirm-email`);
          toast("Thank you. We answer within two working days");
        } catch (err) {
          toast(err.message);
        }
      },
    });
  }
  addEventListener("submit", (e) => {
    if (e.target.id !== "f38") return;
    setTimeout(async () => {
      if (location.hash !== "#partner-sent" && document.body.dataset.v !== "partner-sent") return;
      const v = (sel) => (document.querySelector(sel)?.value || "").trim();
      const email = v("#k-mail");
      try {
        const r = await call("POST", "/api/v1/partner-applications", {
          service: SERVICE[v("#k-type")] || "transfer",
          company: v("#k-co"),
          email,
          phone: v("#k-tel") || undefined,
          size: v("#k-n") || undefined,
        });
        if (!r.emailChecked)
          toast(`One more step: sign in with ${email} to confirm it is your email`);
      } catch (err) {
        toast(err.message);
        go("partners");
      }
    }, 0);
  });

  /* ---------- email and code ---------- */
  addEventListener(
    "submit",
    (e) => {
      const f = e.target;
      if (f.id === "f15") {
        // The design checks the email and opens the code step; then the code is sent.
        setTimeout(async () => {
          if (document.querySelector("#s15b").hidden) return;
          try {
            await call("POST", "/api/auth/email-otp/send-verification-otp", {
              email: mail,
              type: "sign-in",
            });
          } catch (err) {
            toast(
              err.status === 429
                ? "Too many tries. Wait a minute and try again."
                : err.message,
            );
            back15();
          }
        }, 0);
      }
      if (f.id === "f15c") {
        e.preventDefault();
        e.stopImmediatePropagation();
        const v = document.querySelector("#i-code").value.replace(/\D/g, "");
        if (v.length !== 6)
          return bad("#i-code", "#e-code", "The code has six numbers.");
        if (f.dataset.busy) return;
        f.dataset.busy = "1";
        (async () => {
          try {
            await call("POST", "/api/auth/sign-in/email-otp", {
              email: mail,
              otp: v,
            });
            ok("#i-code", "#e-code");
            await load();
            dispatchEvent(new Event("farvay:me"));
            S.email = mail;
            loadTrips();
            if (!me || !me.name || me.name === "Guest") {
              S.name = "";
              panel("c", "#i-name");
            } else signed("email");
          } catch (err) {
            if (err.status === 429)
              bad(
                "#i-code",
                "#e-code",
                "Too many tries. Wait a minute and try again.",
              );
            else
              bad(
                "#i-code",
                "#e-code",
                "That code is not right. Look at the newest email from Ride2Room, or send a new code.",
              );
          } finally {
            delete f.dataset.busy;
          }
        })();
      }
      if (f.id === "f15n") {
        // The design checks the name and goes on; the name and country are saved to the account.
        const name = document.querySelector("#i-name").value.trim();
        const country = document.querySelector("#i-land").value;
        if (name.length >= 2)
          call("PATCH", "/api/v1/me", { name, country })
            .then(() => dispatchEvent(new Event("farvay:me")))
            .catch((err) => toast(err.message));
      }
    },
    true,
  );
  const resend = ACT.resend;
  ACT.resend = () => {
    call("POST", "/api/auth/email-otp/send-verification-otp", {
      email: mail,
      type: "sign-in",
    }).then(resend, (err) =>
      toast(
        err.status === 429
          ? "Too many tries. Wait a minute and try again."
          : err.message,
      ),
    );
  };

  /* ---------- Google, Apple, face or fingerprint ---------- */
  async function social(provider, link) {
    const name = provider === "google" ? "Google" : "Apple";
    if (!ways[provider])
      return toast(`Sign in with ${name} opens soon. Use your email for now`);
    try {
      const r = await call(
        "POST",
        link ? "/api/auth/link-social" : "/api/auth/sign-in/social",
        {
          provider,
          callbackURL: `/account#${link ? "account" : (after || "account").replace(/^#/, "")}`,
          errorCallbackURL: "/account#sign-in",
        },
      );
      if (r && r.url) location.href = r.url;
    } catch (err) {
      toast(err.message);
    }
  }
  ACT.viagoogle = () => social("google");
  ACT.viaapple = () => social("apple");
  ACT.passkey = () =>
    toast(
      "Signing in with your face or fingerprint comes later. Use your email for now",
    );
  const google = ACT.google;
  ACT.google = async () => {
    if (!S.google) return social("google", true);
    try {
      await call("POST", "/api/auth/unlink-account", { providerId: "google" });
      google();
    } catch (err) {
      toast(
        err.code === "FAILED_TO_UNLINK_LAST_ACCOUNT"
          ? "Google is your only way in, so it stays connected"
          : err.message,
      );
    }
  };

  /* ---------- sign out, delete, a copy of my data ---------- */
  const out = ACT.out;
  ACT.out = async () => {
    await call("POST", "/api/auth/sign-out", {}).catch(() => {});
    dispatchEvent(new Event("farvay:me"));
    me = null;
    data = null;
    out();
  };
  const del = ACT.del;
  ACT.del = () => {
    del();
    if (typeof ask === "object" && ask && typeof ask.do === "function") {
      const done = ask.do;
      ask.do = async () => {
        try {
          await call("DELETE", "/api/v1/me");
          dispatchEvent(new Event("farvay:me"));
          me = null;
          data = null;
          done();
        } catch (err) {
          toast(err.message);
        }
      };
    }
  };
  ACT.copy = async () => {
    try {
      const r = await fetch("/api/v1/me/export", {
        credentials: "same-origin",
      });
      if (!r.ok)
        throw new Error("The copy could not be made. Try again in a minute.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "farvay-my-data.json";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("A copy of your data is saved on this device");
    } catch (err) {
      toast(err.message);
    }
  };

  /* ---------- start ---------- */
  const want = (window.__farvayWant || "").replace(/^#/, "");
  // Google and Apple show only once their keys are set; face or fingerprint is not offered yet.
  const showWays = () => {
    for (const [act, on] of [
      ["viagoogle", ways.google],
      ["viaapple", ways.apple],
      ["passkey", ways.passkey],
    ])
      document.querySelectorAll(`[data-act=${act}]`).forEach((b) => {
        b.hidden = !on;
        b.style.display = on ? "" : "none";
      });
  };
  showWays();
  call("GET", "/api/v1/sign-in-ways")
    .then((w) => {
      ways = w;
      showWays();
    })
    .catch(() => {});
  load().then((yes) => {
    if (yes) {
      all();
      if (want && want !== "sign-in" && want !== "sign-up") {
        if (location.hash.slice(1) === want) route();
        else location.hash = want;
      } else go("account");
      loadTrips();
    }
  });
  // Opening My trips (or the account) later loads the newest list.
  addEventListener("hashchange", () => {
    if (S.in && /^#(trips|account|help|offline)/.test(location.hash))
      loadTrips();
  });

  /* ---------- the traveller's cases and the team's answers, above the form (a serve-time addition, ADR 0016) ---------- */
  let cases = [];
  const plain = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const STATUS = { open: "We are on it", answered: "We answered", closed: "Closed" };
  async function loadCases() {
    if (!S.in) return;
    try {
      cases = (await call("GET", "/api/v1/support/cases")).cases;
    } catch {
      cases = [];
    }
    drawCases();
  }
  function drawCases() {
    const host = document.querySelector("#problem .page");
    if (!host) return;
    let box = document.getElementById("cases28");
    const list = S.in ? cases.filter((c) => c.status !== "closed" || Date.now() - Date.parse(c.createdAt) < 30 * 864e5) : [];
    if (!list.length) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("section");
      box.id = "cases28";
      box.setAttribute("aria-labelledby", "h-cases28");
      box.style.cssText = "margin:20px 0 8px";
      host.querySelector(".sub").after(box);
    }
    box.innerHTML =
      '<h2 class="h3" id="h-cases28">Your cases</h2>' +
      list
        .map(
          (c) =>
            `<details class="lr" style="display:block;margin-top:10px"${c.status === "answered" ? " open" : ""}><summary><b>Case ${plain(c.ref)}</b> <span>${plain(STATUS[c.status] || c.status)}</span></summary>` +
            c.messages.map((m) => `<p style="margin:10px 0 0"><small style="display:block;font-weight:600">${m.from === "you" ? "You" : "Ride2Room support"}</small>${plain(m.text)}</p>`).join("") +
            (c.status === "closed"
              ? ""
              : `<form data-case="${plain(c.id)}" style="display:flex;gap:8px;margin-top:12px"><label class="vh" for="cm-${plain(c.id)}">Add to case ${plain(c.ref)}</label><input class="fv-input" id="cm-${plain(c.id)}" autocomplete="off" placeholder="Add something"><button class="fv-btn fv-btn--secondary fv-btn--sm" type="submit">Send</button></form>`) +
            "</details>",
        )
        .join("");
  }
  addEventListener(
    "submit",
    async (e) => {
      const f = e.target.closest && e.target.closest("form[data-case]");
      if (!f) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const i = f.querySelector("input");
      const text = (i.value || "").trim();
      if (text.length < 5) return toast("Write a few words");
      try {
        const r = await fetch(`/api/v1/support/cases/${encodeURIComponent(f.dataset.case)}/messages`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": `cm-${Date.now()}-${Math.random().toString(36).slice(2)}` },
          body: JSON.stringify({ text }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error((j && j.error && j.error.message) || "Something went wrong. Try again in a minute.");
        await loadCases();
        toast("Sent");
      } catch (err) {
        toast(err.message);
      }
    },
    true,
  );
  addEventListener("hashchange", () => {
    if (/^#problem$/.test(location.hash)) loadCases();
  });
  addEventListener("farvay:live-trips", () => loadCases());

  /* ---------- "Something is wrong": a real case about one of the traveller's own bookings (ADR 0016) ---------- */
  const WHY_KEY = { transfer: "ride", hotel: "hotel", ticket: "tower" };
  const caseTrips = () =>
    data
      ? [...data.upcoming, ...data.past].filter((t) => t.id && WHY_KEY[t.kind])
      : [];
  const realAbout = () => {
    const l = caseTrips();
    if (!l.length) return null;
    if (!l.some((t) => `${t.kind}:${t.id}` === S.about))
      S.about = `${l[0].kind}:${l[0].id}`;
    return l.find((t) => `${t.kind}:${t.id}` === S.about);
  };
  const sampleWhich = L.which28,
    sampleWhat = L.what28,
    sampleNow = L.now28;
  // Signed out again: the design's own sample trips come back, so a real booking left in S.about goes.
  const sampleAbout = () => {
    if (String(S.about || "").includes(":")) S.about = "ride";
  };
  L.which28 = () => {
    if (!S.in || !data) return sampleAbout(), sampleWhich();
    const l = caseTrips();
    if (!l.length)
      return '<p>You have no bookings yet. For anything else, <a href="#chat">ask Chista</a>.</p>';
    realAbout();
    return l
      .map((t) => {
        const v = `${t.kind}:${t.id}`;
        const w = view(t);
        return `<label class="lr"><input type="radio" name="about" value="${v}"${S.about === v ? " checked" : ""}><b>${String(w.t).replace(/[<>&"]/g, "")}</b><span>${w.w}</span></label>`;
      })
      .join("");
  };
  L.what28 = () => {
    if (!S.in || !data) return sampleAbout(), sampleWhat();
    const t = realAbout();
    if (!t) return "";
    return (typeof WHAT !== "undefined" ? WHAT[WHY_KEY[t.kind]] || [] : [])
      .map(
        ([k, x]) =>
          `<label class="ch"><input type="radio" name="why" value="${k}"${S.why === k ? " checked" : ""}><span>${x}</span></label>`,
      )
      .join("");
  };
  // The sample "we are ringing the driver now" help is not real yet: on the live site every reason opens the form.
  L.now28 = () => (S.in && data ? "" : sampleNow());
  if (typeof NOWX !== "undefined")
    addEventListener("farvay:live-trips", () => {
      for (const k of Object.keys(NOWX)) delete NOWX[k];
    });
  addEventListener(
    "submit",
    async (e) => {
      if (e.target.id !== "f28" || !S.in || !data) return;
      const t = realAbout();
      const txt = (document.getElementById("b-text").value || "").trim();
      if (!t || !S.why || txt.length < 5) return; // the page explains what is missing
      e.preventDefault();
      e.stopImmediatePropagation();
      const wishes = [...e.target.querySelectorAll('input[name="wish"]')];
      const wish = ["fix", "refund", "know"][Math.max(0, wishes.findIndex((w) => w.checked))];
      try {
        const r = await fetch("/api/v1/support/cases", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "Idempotency-Key": `case-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          },
          body: JSON.stringify({ about: { kind: t.kind, id: t.id }, why: S.why, wish, text: txt }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error((j && j.error && j.error.message) || "Something went wrong. Try again in a minute.");
        document.getElementById("b-text").value = "";
        await loadCases();
        go("problem-sent");
        const sub = document.querySelector("#problem-sent .sub");
        if (sub) sub.textContent = `Case ${j.case.ref}. A person answers on this page, under Something is wrong.`;
      } catch (err) {
        toast(err.message);
      }
    },
    true,
  );
})();
