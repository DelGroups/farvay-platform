/* The shape of a transfer request (ADR 0024): plain one way, with stops, both ways, or a car by the hour. */

/** Whether a request is a plain one-way ride from A to B: only those have the site's fixed price and automatic prices. */
export function plainTrip(r: { kind: string; returnAt: Date | string | null | undefined; stops: readonly unknown[] }) {
  return r.kind === 'transfer' && !r.returnAt && r.stops.length === 0;
}

/** What the traveller sees as the trip's name, e.g. "Old City to Baku airport, and back" or "4 hours from Old City". */
export function tripName(r: { kind: string; fromPlace: string; toPlace: string; hours: number | null; returnAt: Date | null; stops: readonly { at: string }[] }) {
  if (r.kind === 'hourly') return `${r.hours} hours from ${r.fromPlace}`;
  const via = r.stops.length ? ` via ${r.stops.map((s) => s.at).join(' and ')}` : '';
  return `${r.fromPlace} to ${r.toPlace}${via}${r.returnAt ? ', and back' : ''}`;
}
