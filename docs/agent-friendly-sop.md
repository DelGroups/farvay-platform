# SOP: Agent-friendly by design

Status: **mandatory project rule** (Del, 2026-12-24). Applies to every page, component, API and content piece, in design and in code. A page or feature that breaks a MUST rule here is not done, even if Del approved its look.

Why: more and more customers will tell a general AI agent (Grok, ChatGPT, Gemini, Claude, Meta Muse...) "plan my Baku trip and book everything". The agent searches the web, opens a few sites in a browser and picks the one where it can finish the job fastest and safest. It remembers sites where it succeeded. Farvay must be the site it can always finish on. The customer installs nothing.

Background research: internal research note (2026-12-24).

---

## 1. Be found (content and SEO/GEO)

- MUST: every public page has server-rendered HTML with the real content (title, price, place, service). No content that only exists after JS, WebGL or scroll.
- MUST: schema.org JSON-LD on every public page: Organization, WebSite + SearchAction, Service / Product / Offer (with `price`, `priceCurrency`, `availability`), LodgingBusiness / Hotel, Event / TouristAttraction for tickets, AggregateRating + Review (verified bookers only), FAQPage, BreadcrumbList.
- MUST: the first sentence of each page answers its main question in plain words ("A private transfer from Baku airport (GYD) to the city centre costs from 35 AZN and takes about 30 minutes.").
- MUST: `sitemap.xml`, `robots.txt` with Content Signals that allow AI search and AI agents (`search=yes, ai-input=yes`; `ai-train` per Del's choice, default no), `llms.txt` listing the key pages and the agent docs.
- MUST: markdown version of every public page when requested with `Accept: text/markdown` (and at `<url>.md`).
- SHOULD: answer pages for common questions (prices, distances, times, "how to get from GYD to Old City"), updated at least monthly with real data.
- SHOULD (marketing, not code): presence on TripAdvisor, Google Business Profile, Reddit, X and comparison articles; AI agents trust third-party mentions more than our own site.

## 2. Be usable by an agent in a browser

- MUST: price, offer list and final total are visible **without sign-in**. Guest flow goes all the way to payment; sign-in or account creation is offered, never forced before the total is shown.
- MUST: every action is reachable through normal, labelled HTML controls (`<button>`, `<a href>`, `<form>`, `<input>` with `<label>`, correct `type`, `name`, `autocomplete`). No click-only `<div>`s, no canvas-only buttons.
- MUST: 3D, globe, photo motion and scroll stories are optional layers. The always-visible search bar and a plain list path reach every service. An agent must be able to book a transfer without ever touching the globe.
- MUST: no CAPTCHA, puzzle or bot wall in the booking path for verified agents (Web Bot Auth / Visa TAP signed requests, see §4). Risk checks happen silently on the server.
- MUST: no blocking pop-ups, cookie walls or interstitials that cover the main action. Cookie notice is a small bar that does not block clicks.
- MUST: stable, meaningful URLs for every state an agent may need to come back to: city, service, request, offer list, offer, checkout, booking. Back/forward works. Deep links work for a fresh visitor.
- MUST: clear, text error messages next to the field, saying how to fix it. Dates and times in ISO format in the DOM (`<time datetime>`), money always with currency (AZN) as text, not only as image.
- MUST: accessible names everywhere (WCAG 2.2 AA). What a screen reader can use, an agent can use.
- MUST: performance budgets in `standards.md` hold (LCP < 2.5 s etc.). Agents time out on slow pages.
- SHOULD: WebMCP (Chrome origin trial from Chrome 149): register tools for search, get offers, hold offer, start checkout, get booking, using the declarative form annotations where possible. Keep it behind a feature flag until the API is stable.

## 3. Be callable (API first)

- MUST: the website, the apps and the agent channel use **the same public API**. No feature exists only in the UI.
- MUST: OpenAPI spec for every public endpoint, published at `/.well-known/` discovery paths (RFC 9727 API catalog) and in the docs.
- MUST: complete verbs per service: search, instant quote (frequent transfer routes), create request (reverse bid, optional budget, deadline), list offers + webhook/stream for new offers, hold offer (15 min), book, get booking, live trip status (driver location, ETA, flight delay), change, cancel, open dispute.
- MUST: one "whole trip" request: an agent can send flight number + dates + party size + wishes and get a coordinated plan (transfer timed to landing, hotel options, ticket options) from Chista.
- MUST: every response has machine-readable terms: total price incl. all fees and taxes, currency, offer expiry time, cancellation rules, driver wait time, luggage capacity, provider rating and review count.
- MUST: idempotency keys on every write; stable error codes; published rate limits; sandbox with test Baku providers.
- SHOULD: official Farvay MCP server as a thin layer over the same API, with an MCP Server Card at `/.well-known/`; listed in the ChatGPT apps directory, Claude connectors directory and the official MCP registry before Baku launch.
- LATER: UCP manifest (`/.well-known/ucp`), A2A endpoint for agent-to-Chista conversation.

## 4. Be trusted and safe

- MUST: agents act for a user only through OAuth 2.1 (PKCE, dynamic client registration) with a consent screen: allowed actions, spending cap, expiry, and a "Connected agents" page in the account to see and revoke access.
- MUST: verify signed agent traffic (Web Bot Auth, Visa Trusted Agent Protocol) through Cloudflare; unsigned automated traffic gets normal rate limits, not a hard block on public read pages.
- MUST: a booking or payment is never confirmed without the user's explicit approval (in our UI, or inside the cap the user set for that agent).
- MUST: provider-written text sent to agents is sanitised and marked as data, so it cannot carry hidden instructions (prompt injection) to the customer's agent.
- MUST: offer details and provider prices are shown only for a real request by a real (guest or signed-in) user; no bulk price scraping. Hold limits per user and per agent.
- MUST: same price for agents and humans. No hidden agent surcharge.

## 5. Be payable

- MUST (launch): the agent can prepare everything and get a secure payment link (`continue_url`) for the owner; the owner pays on our hosted payment page (Apple Pay / Google Pay / card).
- SHOULD (after launch): saved payment method + per-agent spending cap lets a connected agent pay without a click.
- LATER: UCP checkout, AP2 mandates; ACP only if a Stripe entity exists.

## 6. Every page/feature checklist (copy into each issue and design handoff)

- [ ] Real content in server HTML; JSON-LD for the page type; first sentence answers the question.
- [ ] Markdown version works.
- [ ] Price/total visible without sign-in; guest can reach payment.
- [ ] All actions are labelled native controls; works with keyboard and screen reader.
- [ ] Works with 3D/motion off and JS-heavy layers not loaded.
- [ ] No blocking pop-up or CAPTCHA in the path.
- [ ] Stable URL for each state; deep link works.
- [ ] The same action exists in the public API (and MCP/WebMCP tool if listed in §2–3).
- [ ] Machine-readable terms (total, currency, expiry, cancellation).
- [ ] Playwright "agent run" test passes: a script that uses only accessible names and the markdown/API completes the flow.

## 7. How this is checked

- Design: each page design states its agent path (how an agent finds, reads and completes the page) in the handoff notes. Del approves look; the reviewer checks this SOP.
- CI: JSON-LD validation, markdown negotiation test, axe, Lighthouse, and an "agent run" Playwright test per main flow (transfer, hotel, ticket) using only role/name selectors with motion and WebGL disabled.
- Monthly: Cloudflare Agent Readiness scan; test the main flows with at least two real general agents (e.g. ChatGPT agent, Gemini, Grok, Claude) and log where they got stuck.
