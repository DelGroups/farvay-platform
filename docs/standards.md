# Farvay standards and review gates

A change is done only when the gates below that apply to it are met. Reviewers check against this file, not against the author's description.

## 1. Security (OWASP ASVS 5.0, Level 2)

Checked on every PR that touches the area:

- **Authentication:** library-based (Better Auth); passkeys or email magic link + Google/Apple; rate limits on login and code entry; sessions rotate on login; secure, HttpOnly, SameSite cookies.
- **Access control:** deny by default; every read and write checks ownership on the server; an automated test per endpoint proves cross-user access is refused (customer A vs B, provider X vs Y, provider vs customer data).
- **Input and output:** validate every input with a schema (zod) at the boundary; parameterized queries only; output encoded; no `dangerouslySetInnerHTML` with user or provider text.
- **Secrets:** environment only, never in code, logs or prompts; secret scan in CI.
- **Dependencies:** lockfile committed; audit in CI; no package added without a reason in the PR.
- **Headers:** strict CSP, HSTS, frame-ancestors none, referrer policy.
- **Logging:** security events logged without personal data or tokens.
- **Money:** amounts in integer minor units with currency; idempotency keys on every payment call; webhook signatures verified; booking and payment states change only through the event log.

## 2. AI assistant (OWASP Top 10 for LLM applications)

- Provider bids, user messages and fetched pages are passed as data in clearly delimited fields, never merged into instructions.
- The assistant's tools are least-privilege: it can draft requests and propose bookings; only a customer click confirms a booking or payment.
- A fixed eval set (good requests, edge cases, prompt-injection attempts inside bids) runs in CI; a drop in score blocks the merge.
- Per-user and global spend caps; graceful fallback to plain forms if the model is unavailable.
- Memory per customer is visible and deletable by that customer.

## 3. Payments (PCI-DSS 4.0 via provider)

- Hosted payment page or provider iframe only; Farvay never receives card numbers (target: SAQ A).
- The `payments` module exposes one interface; provider adapters sit behind it. A sandbox adapter is used until Del names the provider.

## 4. Privacy (GDPR + Azerbaijan personal data law)

- Data minimization; purpose stated at collection; consent for marketing separate from booking.
- Customer can export and delete account data and assistant memory; deletion is tested.
- Data hosted in the EU; processors (AI provider, email, payments) listed in the privacy policy.

## 5. Accessibility (WCAG 2.2 AA)

- Full booking possible with keyboard and screen reader; every 3D scene has an equivalent 2D path.
- `prefers-reduced-motion` disables scroll-motion and camera flights.
- axe in CI with zero serious violations; manual check of the main flows each month.

## 6. Performance (Core Web Vitals, p75 mobile)

- LCP < 2.5 s, INP < 200 ms, CLS < 0.1; Lighthouse CI budgets block regressions.
- 3D loads after the first paint, with a size budget per scene and a lighter mobile version.

## 7. UX

- Total price including all fees shown before payment; cancellation rules shown next to every offer.
- Booking in at most 3 steps after choosing an offer.
- Every new flow is tested with 5 real users before its phase closes.

## 8. Reliability

- 99.9% availability target; encrypted daily off-server backups; restore tested monthly.
- Errors to Sentry; uptime alerts; every deploy can be rolled back.

## Gate before the first real payment

All of: sections 1–4 checklists complete for the payment flow, two independent agent reviews of payments and access control, full CI green, 20 end-to-end test bookings on the sandbox. An independent human penetration test is **optional but recommended** at this point.
