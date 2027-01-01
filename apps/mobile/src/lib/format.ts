/** Small pure helpers: money, Baku time, luggage. No React here, so they run in plain Node tests. */

/** Prices always show AZN, with tabular figures in the UI. 26 -> "26 AZN", 1140 -> "1,140 AZN", 12.5 -> "12.50 AZN". */
export function azn(n: number): string {
  const whole = Number.isInteger(n);
  const s = n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `${s} AZN`;
}

/** Baku is UTC+4 all year (no summer time). */
export const BAKU_OFFSET_MIN = 4 * 60;

function bakuParts(d: Date) {
  const t = new Date(d.getTime() + BAKU_OFFSET_MIN * 60_000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), day: t.getUTCDate(), wd: t.getUTCDay(), h: t.getUTCHours(), min: t.getUTCMinutes() };
}
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "14:30" in Baku time. */
export function bakuTime(iso: string | Date): string {
  const p = bakuParts(new Date(iso));
  return `${pad(p.h)}:${pad(p.min)}`;
}
/** "Sat 2 Jan" in Baku time. */
export function bakuDay(iso: string | Date): string {
  const p = bakuParts(new Date(iso));
  return `${WD[p.wd]} ${p.day} ${MO[p.m]}`;
}
/** "Sat 2 Jan, 14:30" in Baku time. */
export function bakuWhen(iso: string | Date): string {
  return `${bakuDay(iso)}, ${bakuTime(iso)}`;
}
/** A day string "2027-01-02" -> "Sat 2 Jan". */
export function dayLabel(day: string): string {
  return bakuDay(`${day}T12:00:00+04:00`);
}

/** ISO with the Baku offset, as the API wants: 2027-02-06T09:30:00+04:00. */
export function bakuIso(d: Date): string {
  const p = bakuParts(d);
  return `${p.y}-${pad(p.m + 1)}-${pad(p.day)}T${pad(p.h)}:${pad(p.min)}:00+04:00`;
}

/** The next pickup time we offer for "Later": at least an hour from now, on a quarter hour. */
export function nextPickup(now = new Date(), minMinutes = 60): Date {
  const t = new Date(now.getTime() + minMinutes * 60_000);
  const q = 15 * 60_000;
  return new Date(Math.ceil(t.getTime() / q) * q);
}

/** "in 4 min", "in 1 h 20 min", "now". */
export function inMinutes(iso: string, now = Date.now()): string {
  const m = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  return `in ${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

export type Luggage = { cabin: number; medium: number; large: number; xl: number };
export type LuggagePoints = Partial<Record<keyof Luggage, number>>;

/** Luggage points against a class's published limit. The app never picks a car: it only says a class is too small. */
export function luggagePointsOf(l: Luggage, pts: LuggagePoints): number {
  return (Object.keys(l) as (keyof Luggage)[]).reduce((s, k) => s + l[k] * (pts[k] ?? 0), 0);
}
export function bagsOf(l: Luggage): number {
  return l.cabin + l.medium + l.large + l.xl;
}

/** "2 people · 3 bags" */
export function peopleBags(people: number, bags: number): string {
  return `${people} ${people === 1 ? 'person' : 'people'} · ${bags} ${bags === 1 ? 'bag' : 'bags'}`;
}

/** "1 cabin, 2 large" from a luggage list, for summaries. */
export function bagWords(l: { cabin: number; medium: number; large: number; xl: number; special?: { kind: string }[] } | null | undefined): string {
  if (!l) return 'no bags';
  const parts = ([['cabin', 'cabin'], ['medium', 'medium'], ['large', 'large'], ['xl', 'extra large']] as const).filter(([k]) => l[k] > 0).map(([k, w]) => `${l[k]} ${w}`);
  for (const x of l.special ?? []) parts.push(x.kind.replace(/_/g, ' '));
  return parts.length ? parts.join(', ') : 'no bags';
}

const LEVEL: Record<string, string> = { economy: 'Economy', comfort: 'Comfort', premium: 'Premium' };
const CAR: Record<string, string> = { sedan: 'sedan', suv: 'SUV', van: 'van' };
/** "Comfort sedan" from the request's car and level. */
export function carClass(car: string, level: string): string {
  return `${LEVEL[level] ?? level} ${CAR[car] ?? car}`;
}
