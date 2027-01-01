/**
 * Chista's quick trip from a traveller's post (social design v2, screen "Plan this with Chista").
 * The numbers follow the trip planner's own estimate (W35 design: a car = max(28, km x 0.18 rounded to 5) AZN, x1.42 for
 * more than 4 people; a night = the town's hotel price x level x rooms; sights per person, children half), so the plan it
 * opens shows the same kind of total. It is an estimate until drivers and hotels answer; nothing is booked or paid here.
 */
import { TOWNS, townRoad, type TownId } from './towns';

/** Hotel price for a comfortable room and the sights with their usual price, copied from the planner design (W35). */
const CITY: Record<TownId, { hotel: number; sights: [string, number][] }> = {
  baku: {
    hotel: 140,
    sights: [
      ['Palace of the Shirvanshahs', 24],
      ['Maiden Tower', 19],
      ['Heydar Aliyev Center', 15],
      ['Ateshgah fire temple', 15],
      ['Mud volcanoes, Gobustan', 15],
      ['Bay cruise', 25],
      ['Carpet Museum', 10],
      ['Highland Park and the Flame Towers', 0],
      ['Yanardag, the burning hill', 15],
      ['Boulevard and Little Venice', 0],
    ],
  },
  shamakhi: {
    hotel: 120,
    sights: [
      ['Friday Mosque', 0],
      ['Diri Baba tomb in Maraza', 4],
      ['Pirgulu observatory', 10],
      ['Yeddi Gumbaz tombs', 0],
      ['Wine tasting in Meysari', 35],
    ],
  },
  lahij: {
    hotel: 70,
    sights: [
      ['Coppersmiths’ street', 0],
      ['Lahij museum', 3],
      ['Walk to the old fortress with a guide', 25],
      ['Make a copper piece with a smith', 20],
    ],
  },
  gabala: {
    hotel: 150,
    sights: [
      ['Tufandag cable cars', 20],
      ['Nohur lake', 0],
      ['Seven Beauties waterfall', 3],
      ['Old Gabala, the ruined city', 3],
      ['Udi church in Nij', 0],
      ['Gabaland park', 15],
    ],
  },
  sheki: {
    hotel: 90,
    sights: [
      ['Khan’s Palace', 15],
      ['Caravanserai courtyard', 0],
      ['Old church of Kish', 5],
      ['Halva and tea in the old town', 8],
      ['Shekikhanovs’ House', 5],
      ['Shebeke glass workshop', 0],
    ],
  },
  ganja: {
    hotel: 90,
    sights: [
      ['Goygol lake park', 5],
      ['Nizami’s tomb', 0],
      ['Javad Khan street', 0],
      ['Bottle House', 0],
      ['Shah Abbas Mosque and the old bath', 0],
      ['Imamzadeh', 0],
    ],
  },
  quba: {
    hotel: 110,
    sights: [
      ['Khinalig village by off-road car', 120],
      ['Tengi gorge', 0],
      ['Museum in the Red Town', 5],
      ['Friday Mosque', 0],
      ['Qechresh forest', 0],
      ['Carpet weavers’ workshop', 0],
    ],
  },
  lankaran: {
    hotel: 80,
    sights: [
      ['Tea garden and a tasting', 10],
      ['Hirkan forest park', 5],
      ['Beach by the Caspian', 0],
      ['Round tower and the lighthouse', 0],
      ['Khan’s House', 3],
      ['Istisu hot springs', 10],
    ],
  },
};

/** Which planner town a post's place belongs to (posts name a town or a well-known sight, never the spot). */
const PLACE_TOWN: Record<string, TownId> = {
  ...Object.fromEntries(Object.entries(TOWNS).map(([k, v]) => [v.name.toLowerCase(), k as TownId])),
  'old city, baku': 'baku',
  'heydar aliyev center, baku': 'baku',
  gobustan: 'baku',
  shahdag: 'quba',
  'khinalig, quba': 'quba',
};

/** One more town that fits on the way back, offered as a chip ("Add Sheki"). */
const EXTRA: Partial<Record<TownId, TownId>> = {
  gabala: 'sheki',
  sheki: 'gabala',
  shamakhi: 'gabala',
  lahij: 'shamakhi',
  ganja: 'sheki',
  quba: 'gabala',
};

export function townOfPlace(place: string | null | undefined): TownId | null {
  return (place && PLACE_TOWN[place.trim().toLowerCase()]) || null;
}

export function extraFor(town: TownId): { id: TownId; name: string } | null {
  const x = EXTRA[town];
  return x ? { id: x, name: TOWNS[x].name } : null;
}

export type DraftInput = {
  town: TownId;
  day: string;
  adults: number;
  kids: number;
  nights: number;
  cheaper?: boolean;
  extra?: boolean;
  share?: boolean;
};
export type DraftRow = { what: string; detail: string; amount: number };
export type Draft = {
  towns: string[];
  days: number;
  rows: DraftRow[];
  total: number;
  perPerson: number;
  planUrl: string;
  say: string;
};

const time = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function carPrice(km: number, people: number) {
  return Math.round(Math.max(28, Math.round(km * 0.18) * 5) * (people > 4 ? 1.42 : 1));
}

/** The first paid sights of a town: two in Baku, one elsewhere. */
function tickets(town: TownId) {
  return CITY[town].sights.filter((s) => s[1] > 0).slice(0, town === 'baku' ? 2 : 1);
}

export function draft(i: DraftInput): Draft {
  const n = i.adults + i.kids;
  const rooms = Math.max(1, Math.ceil(i.adults / 2));
  const level = i.cheaper ? 0.6 : 1;
  const bed = i.cheaper ? 'Simple hotel' : 'Comfortable hotel';
  const car = n > 4 ? 'Economy van' : 'Economy sedan';
  const rows: DraftRow[] = [];
  const x = i.extra && i.town !== 'baku' ? extraFor(i.town) : null;
  const stops: { id: TownId; nights: number }[] = [{ id: i.town, nights: i.nights }];
  if (x) stops.push({ id: x.id, nights: 1 });
  let from: TownId = 'baku';
  const leg = (to: TownId) => {
    const r = townRoad(from, to);
    if (r) {
      const full = carPrice(r.km, n);
      const amount = i.share ? Math.round((full * n) / (n + 2)) : full;
      rows.push({
        what: `Car, ${TOWNS[from].name} to ${TOWNS[to].name}`,
        detail: `${car}, ${time(r.minutes)}${i.share ? '. Shared with 2 more travellers, if we find them' : ''}`,
        amount,
      });
    }
    from = to;
  };
  for (const s of stops) {
    if (s.id !== 'baku') leg(s.id);
    if (s.nights > 0)
      rows.push({
        what: `${bed}, ${TOWNS[s.id].name}, ${plural(s.nights, 'night')}`,
        detail: `${plural(rooms, 'room')}, breakfast`,
        amount: Math.round(CITY[s.id].hotel * level * s.nights * rooms),
      });
    for (const [name, price] of tickets(s.id))
      rows.push({
        what: name,
        detail: `Tickets for ${n}${i.kids ? ', children at half price' : ''}`,
        amount: Math.round(price * (i.adults + i.kids * 0.5)),
      });
  }
  if (from !== 'baku') leg('baku');
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const h = i.cheaper ? 'l' : 'm';
  const route = i.town === 'baku' ? `baku${i.nights}${h}` : [`baku0${h}`, ...stops.map((s) => `${s.id}${s.nights}${h}`), `baku0${h}`].join('-');
  const days = stops.reduce((a, s) => a + s.nights, 0) + 1;
  const see = stops.flatMap((s) => CITY[s.id].sights.slice(0, 3).map((q) => q[0]));
  const when = new Date(`${i.day}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const names = stops.map((s) => TOWNS[s.id].name).join(' and ');
  return {
    towns: i.town === 'baku' ? ['Baku'] : ['Baku', ...stops.map((s) => TOWNS[s.id].name), 'Baku'],
    days,
    rows,
    total,
    perPerson: Math.round(total / n),
    planUrl: `/plan#plan--${i.day}--${i.adults}a${i.kids}k--${route}`,
    say:
      `Here is a ${days}-day trip to ${names} for ${plural(n, 'person', 'people')}, leaving on ${when}. You see ${see.join(', ')}.` +
      (i.share ? ' I turn sharing on for the car and tell you when someone goes your way.' : ''),
  };
}

/** Short answers for the "Ask Chista" box under a post. */
export function answers(town: TownId, day: string): [string, string][] {
  const r = townRoad('baku', town);
  const d = draft({ town, day, adults: 2, kids: 0, nights: 1 });
  const name = TOWNS[town].name;
  return [
    [
      'How do I get there?',
      town === 'baku' || !r
        ? 'Fly into Baku. The car from the airport to the city takes about 30 minutes, and in town a driver can take you from place to place.'
        : `By car with a driver from Baku, about ${time(r.minutes)}. A car is about ${carPrice(r.km, 2)} AZN each way, for the car, not a person.`,
    ],
    [
      'What does it cost?',
      `Two days in ${name} for two people come to about ${d.total} AZN: ${town === 'baku' ? 'one night and the first sights' : 'the car both ways, one night and the first sights'}. It is an estimate until drivers and hotels answer.`,
    ],
  ];
}
