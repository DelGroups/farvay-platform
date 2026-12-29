import { addDays, bakuToday } from './hotels';
import { COMBOS, KINDS, PLACES, type Combo, type Place } from './ticket-data';

export { COMBOS, KINDS, PLACES };
export type { Combo, Place };

/*
 * Ticket rules, as the approved ticket page shows them (ADR 0011):
 * - fixed prices, booked at once: no bidding. A day the place is closed cannot be booked.
 * - today: open-entry places until an hour before closing; the boat until 15 minutes before it leaves.
 * - free to cancel until the end of the day before the visit; a ticket for today cannot be cancelled.
 * - a combo ticket is one price a head for every paying ticket type, for all its places on the same day.
 */

export const placeById = (id: string) => PLACES.find((p) => p.id === id);
export const comboById = (id: string) => COMBOS.find((c) => c.id === id);

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const bakuMinutes = (now: Date) => {
  const b = new Date(now.getTime() + 4 * 3600e3);
  return b.getUTCHours() * 60 + b.getUTCMinutes();
};
/** Monday first, as the page's hours. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

export function hoursOn(p: Place, day: string): [string, string] | null {
  return p.hours[weekday(day)] ?? null;
}

/** Seats left on the sample boat, the same numbers the page shows, before Farvay's own sales are taken off. */
export function sampleSeats(day: string, slot: string): number {
  const d = new Date(`${day}T00:00:00Z`);
  const n = ((d.getUTCDate() * 7 + minutes(slot) / 30) | 0) % 11;
  return n === 3 || (d.getUTCDay() === 6 && slot === '18:00') ? 0 : n < 4 ? n + 3 : 40 - n;
}

/** Why this place cannot be booked for this day and time, or null when it can. */
export function closedReason(p: Place, day: string, slot: string | undefined, now = new Date()): string | null {
  const today = bakuToday(now);
  if (day < today) return 'This day has passed.';
  if (day > addDays(today, 365)) return 'Tickets are sold up to a year ahead.';
  const h = hoursOn(p, day);
  if (!h) return `${p.name} is closed on that day.`;
  if (p.slots) {
    if (!slot || !p.slots.includes(slot)) return `Choose one of the times: ${p.slots.join(', ')}.`;
    if (day === today && minutes(slot) <= bakuMinutes(now) + 15) return 'This boat leaves too soon to book.';
    return null;
  }
  if (slot) return `${p.name} has no fixed times: the ticket is for the whole day.`;
  if (day === today && bakuMinutes(now) > minutes(h[1]) - 60) return `${p.name} closes within the hour today.`;
  return null;
}

export type Quantities = Record<string, number>;

/** Price of one item in AZN: each ticket type's price, or the combo's price a head for every paying type. */
export function itemPrice(p: Place, q: Quantities, combo?: Combo): number {
  return p.types.reduce((s, t) => s + (q[t.id] ?? 0) * (combo && t.price ? combo.price : t.price), 0);
}

/** The last day to cancel for free, or null when it can no longer be cancelled (a ticket for today). */
export function freeCancelUntil(day: string, now = new Date()): string | null {
  const last = addDays(day, -1);
  return last >= bakuToday(now) ? last : null;
}

export { bakuToday };
