/**
 * Where the payment page sends the person back after paying (ADR 0043): only the Ride2Room apps' own addresses
 * (ride2room:// and ride2room-driver://) or a path on this site. Anything else is dropped, so the page can't be used to
 * send people to another site.
 */
export function safeReturnTo(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 300) return null;
  if (/^ride2room(-driver)?:\/\/[A-Za-z0-9/_.~%?=&-]*$/.test(raw)) return raw;
  if (/^\/(?![/\\])[A-Za-z0-9/_.~%?=&#-]*$/.test(raw)) return raw;
  return null;
}

/** The return address with what happened added, e.g. ride2room://trip/abc?payment=p1&status=paid. */
export function withOutcome(to: string, payment: string, status: 'paid' | 'failed') {
  // The outcome goes before any #part, so /account#trips becomes /account?payment=..#trips.
  const cut = to.indexOf('#');
  const [base, hash] = cut < 0 ? [to, ''] : [to.slice(0, cut), to.slice(cut)];
  return `${base}${base.includes('?') ? '&' : '?'}payment=${encodeURIComponent(payment)}&status=${status}${hash}`;
}
