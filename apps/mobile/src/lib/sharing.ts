/** Lobby trip sharing (site ADR 0041 parts 4a and 4b). Types and pure helpers; no relative imports. */
import type { Author } from './lobby';

export type Place = { id: string; name: string };
export type Bags = { small: number; medium: number; large: number };
export type Sharing = {
  id: string;
  what: 'car';
  from: Place;
  to: Place;
  day: string;
  flexible: boolean;
  people: number;
  bags: Bags;
  area: string;
  leave: { from: string; to: string };
  language: string | null;
};
export type Party = Omit<Sharing, 'language'> & { person: Author };
export type Match = {
  target: string;
  travellers: Party[];
  people: number;
  bags: number;
  car: 'sedan' | 'van';
  leaveAt: string;
  estimate: { currency: string; alone: number; together: number; car: number; keep: number; km: number; minutes: number; note: string };
};
export type MySharing = Sharing & { group: string | null; asked: { id: string; target: string; at: string }[]; matches: Match[] };
export type AskForMe = { id: string; person: Author; sharing: Sharing; message: string; until: string };
export type GroupStatus = 'open' | 'asking' | 'picked' | 'booking' | 'booked' | 'ended';
export type Group = {
  id: string;
  from: string;
  to: string;
  day: string;
  travellers: Party[];
  people: number;
  bags: number;
  car: string;
  leaveAt: string;
  estimate: { currency: string; yourPart: number; car: number; alone: number } | null;
  status: GroupStatus;
  opener: boolean;
  offers: { id: string; company: string; car: string; year: number; totalMinor: number; yourPartMinor: number; currency: string; expiresAt: string }[];
  parts: { mine: boolean; seats: number; amountMinor: number; status: 'due' | 'held' | 'charged' | 'released' | 'given_up' }[];
  payBy: string | null;
  booking: { ref: string; status: string } | null;
  next: string;
  messages: { id: string; by: Author; mine: boolean; text: string; createdAt: string }[];
};

/** Roads the server takes (site FROM / TO lists). */
export const SHARE_FROM: Place[] = [
  { id: 'baku', name: 'Baku' },
  { id: 'gyd', name: 'Baku airport (GYD)' },
  { id: 'gabala', name: 'Gabala' },
  { id: 'sheki', name: 'Sheki' },
  { id: 'quba', name: 'Quba' },
];
export const SHARE_TO: Place[] = [
  { id: 'shahdag', name: 'Shahdag' },
  { id: 'gabala', name: 'Gabala' },
  { id: 'sheki', name: 'Sheki' },
  { id: 'quba', name: 'Quba' },
  { id: 'lankaran', name: 'Lankaran' },
  { id: 'gobustan', name: 'Gobustan' },
  { id: 'baku', name: 'Baku' },
];
export const SHARE_AREAS = ['Old City area', 'Sea front area', 'Nizami street area', 'City centre area', 'White City area', 'Airport', 'Town centre'];
export const SHARE_LANGUAGES = ['English', 'Russian', 'Azerbaijani', 'German'];
export const LEAVE_TIMES = ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'];

/** The site's car rule: sedan up to 4 people and 8 bag points, van up to 7 and 16 (small 1, medium 2, large 3). */
export function carFor(people: number, bags: Bags): 'sedan' | 'van' | null {
  const pts = bags.small + bags.medium * 2 + bags.large * 3;
  if (people <= 4 && pts <= 8) return 'sedan';
  if (people <= 7 && pts <= 16) return 'van';
  return null;
}

export function bagLine(b: Bags): string {
  const p = [b.small && `${b.small} small`, b.medium && `${b.medium} medium`, b.large && `${b.large} large`].filter(Boolean);
  return p.length ? `${p.join(', ')} ${p.length === 1 && (b.small || b.medium || b.large) === 1 ? 'bag' : 'bags'}` : 'no bags';
}

/** "5 h 20 min left", "12 min left", or "time is up". */
export function timeLeft(iso: string, now = Date.now()): string {
  const m = Math.floor((Date.parse(iso) - now) / 60000);
  if (m <= 0) return 'time is up';
  if (m < 60) return `${m} min left`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min left`;
}

/** Whole manat from minor units. */
export const fromMinor = (n: number) => Math.round(n / 100);

/** What the group screen offers next, from the group's state and who you are. */
export function groupStep(g: Pick<Group, 'status' | 'opener' | 'parts' | 'offers'>): 'ask_drivers' | 'wait_drivers' | 'wait_offers' | 'pick' | 'pay' | 'wait_others' | 'booking' | 'booked' | 'ended' {
  if (g.status === 'open') return g.opener ? 'ask_drivers' : 'wait_drivers';
  if (g.status === 'asking') return g.offers.length ? 'pick' : 'wait_offers';
  if (g.status === 'picked') return g.parts.some((p) => p.mine && p.status === 'due') ? 'pay' : 'wait_others';
  if (g.status === 'booking') return 'booking';
  if (g.status === 'booked') return 'booked';
  return 'ended';
}

/** A road end's name from its id (the group answer sends ids). */
export function placeName(id: string): string {
  return SHARE_FROM.find((p) => p.id === id)?.name ?? SHARE_TO.find((p) => p.id === id)?.name ?? id;
}
