# ADR 0023: How a payment gateway tells us a payment ended

Status: accepted, 2026-12-31. Builds on ADR 0002. The real gateway is still Del's choice; this is the part every gateway needs.

## Decision

- **One address per gateway:** `POST /api/v1/payments/notice/{gateway}`. No sign-in: a notice counts only when it is **signed** with that gateway's secret, **fresh** (within 5 minutes), for a payment **made through that gateway**, and, for a success, for **exactly the amount and currency** we asked. A notice with the wrong amount is refused and written in the payment's history.
- **Each notice counts once:** the `payment_notice` table keeps the gateway's own notice id. Gateways repeat notices; a repeat gets the same answer and settles nothing twice. Settling itself is unchanged (row locks, late or cancelled payments go straight back).
- **A notice that could not be settled is forgotten** (its row deleted, the error answered), so the gateway's next try is taken again rather than answered as a repeat.
- **Late notices are written down, not acted on:** every notice is recorded as `payment.notice` (with the gateway's id, for tracing). A notice that contradicts how the payment already ended, such as "succeeded" after "failed", is also recorded as `payment.notice_late` for the team to check and refund; it books nothing.
- **The sandbox uses the same path today:** its test page signs a notice (HMAC-SHA256 over `timestamp.body`, header `R2R-Signature: t=…,v1=…`) with `PAYMENTS_SANDBOX_SECRET`, or a value derived from the site's own secret, and hands it to the same checks. With `PAYMENTS_SANDBOX=0` the sandbox address answers 404.
- **A real gateway** adds one notice reader (its own signature scheme and secret, in Vercel settings), one checkout link, and its name on the payment rows. Nothing else changes.

## Still to do when Del names the gateway

- Refunds through the gateway: today a refund is recorded as an event and the payment row; with a real gateway each `payment.refunded` must also be sent to the gateway from a queue outside the database transaction, with retries, and its reply recorded.
- Asking the gateway for a payment's state when a notice never arrives (a daily check of payments still pending).
- Show `payment.notice_late` in the admin Payments page as needing someone.
- Paying providers after the service (`payoutToProvider` in ADR 0002), from the event history, not a formula.
