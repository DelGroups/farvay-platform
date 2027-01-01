/** Lobby, the social part (site community API, approved design v2 + third look). Pure helpers, no relative imports. */
export type Author = { handle: string; name: string; initials: string; colour: string; idChecked: boolean; sample: boolean; avatarUrl: string | null };
export type Photo = { url: string; smallUrl: string; width: number; height: number; alt: string };
export type Attach =
  | { kind: 'plan'; title: string; route: string; people: number; days: number; perPerson?: number; story?: string }
  | { kind: 'chista'; dest: string }
  | { kind: 'share'; to: string }
  | { kind: 'ticket'; name: string; from: number };
export type Post = {
  id: string;
  kind: 'post' | 'story';
  author: Author;
  caption: string;
  place: string | null;
  audience: 'everyone' | 'followers' | 'me';
  attach: Attach | null;
  booked: boolean;
  sample: boolean;
  photos: Photo[];
  likes: number;
  comments: number;
  likedByMe: boolean;
  savedByMe: boolean;
  mine: boolean;
  shown: boolean;
  hidden: boolean;
  createdAt: string;
  url: string;
};
export type Page<T> = { items: T[]; nextCursor: string | null };
export type Comment = { id: string; text: string; author: Author; mine: boolean; hidden: boolean; createdAt: string };
export type Person = { handle: string; name: string; home: string | null; languages: string | null; about: string | null; colour: string; initials: string; idChecked: boolean; sample: boolean; followers: number; following: number; followedByMe?: boolean; me?: boolean };
export type StoryGroup = { author: Author; stories: Post[] };

/** Places a post may name (the server's list): the town or the sight, never the exact spot. */
export const LOBBY_PLACES = ['Baku', 'Old City, Baku', 'Heydar Aliyev Center, Baku', 'Gobustan', 'Shamakhi', 'Lahij', 'Gabala', 'Sheki', 'Ganja', 'Quba', 'Lankaran', 'Shahdag', 'Khinalig, Quba'];

export const REPORT_REASONS = [
  'Spam or an advert',
  'False or misleading',
  'Rude or hateful',
  'Asks for contact details or payment outside Ride2Room',
  'Unsafe behaviour on a shared ride',
  'A photo of me or someone else without consent',
  'Something else',
] as const;

/** "2 hours ago", "3 days ago", then the date. */
export function ago(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} ${d === 1 ? 'day' : 'days'} ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Baku' });
}

/** Merges a fresh page into a list without doubles (a post may move while paging). */
export function mergePage<T extends { id: string }>(have: T[], page: T[]): T[] {
  const seen = new Set(have.map((x) => x.id));
  return [...have, ...page.filter((x) => !seen.has(x.id))];
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A conversation as the list shows it: open, a request to you, or your request not yet accepted. */
export type LobbyThread = { id: string; state: 'open' | 'request' | 'sent'; with: Author; last: LobbyMessage | null; unread: number; lastAt: string };
export type LobbyMessage = { id: string; mine: boolean; text: string; post: { id: string; url: string; author: Author; caption: string } | null; createdAt: string };
export type LobbyChat = { id: string; state: LobbyThread['state']; with: Author; messages: LobbyMessage[] };

/** The red count on the messages button: conversations with something unread, plus requests waiting for you. */
export function unreadThreads(list: LobbyThread[]): number {
  return list.filter((t) => t.unread > 0 || t.state === 'request').length;
}

/** Adds newer messages (from ?after=) without doubles, oldest first. */
export function addMessages(have: LobbyMessage[], more: LobbyMessage[]): LobbyMessage[] {
  const seen = new Set(have.map((m) => m.id));
  return [...have, ...more.filter((m) => !seen.has(m.id))];
}
