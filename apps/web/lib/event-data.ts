import { DEFAULT_CITY } from './destinations';
/*
 * Concerts, theatre and shows for children (approved event ticket design, Del 2027-01-01). Fixed prices set by the seller,
 * no offers (ADR 0036). Everything here is the design's SAMPLE programme: events, halls, prices and rules are invented.
 * `cancel` is the text shown to people; `cancelRule` is the same rule for the server (null = cannot be cancelled).
 */
import type { SellerId } from './ticket-data';

export type EventKind = 'concert' | 'theatre' | 'kids';
export type Band = 'P' | 'A' | 'B' | 'C';
/** [id, name, what it is, price AZN, places in all] */
export type Zone = [string, string, string, number, number];
export type EventItem = {
  /** Its city (ADR 0053). Left out: the launch city, where every sample entry is today. */
  city?: string;
  id: string;
  k: EventKind;
  t: string;
  say: string;
  v: string;
  where: string;
  geo: string;
  runs: string;
  lang: string;
  age: string;
  doors: string;
  cancel: string;
  cancelRule: { hoursBefore: number; refundPct: number } | null;
  /** [YYYY-MM-DD, HH:MM], Baku time */
  ses: [string, string][];
  hall: 'hall' | 'chamber' | null;
  price: Partial<Record<Band, number>> | null;
  zones: Zone[] | null;
  more: string;
  pic: string;
  alt: string;
};
export type Hall = {
  parts: { id: string; name: string; rows: number; blocks: number[] }[];
  bands: [string, number, number, number[], Band][];
};

/** Every event comes from the city's ticket seller (a stand-in until a contract is signed, ADR 0034). */
export const EVENT_SELLER: SellerId = 'city-seller';
export const EVENTS: EventItem[] = [
  {
    id: 'little-carpet-weaver',
    k: 'kids',
    t: 'The Little Carpet Weaver',
    say: 'A puppet story about a girl, a sheep and the carpet they make together.',
    v: 'Little Lantern Puppet Theatre',
    where: 'Old City, 5 minutes on foot from the sea gate',
    geo: '40.3662,49.8352',
    runs: '45 min, no break',
    lang: 'In Azerbaijani. Easy to follow without the words',
    age: 'From 3 years',
    doors: '30 minutes before',
    cancel: 'This ticket can’t be cancelled or changed.',
    ses: [
      ['2027-01-02', '11:00'],
      ['2027-01-02', '14:00'],
      ['2027-01-03', '11:00'],
      ['2027-01-09', '11:00'],
    ],
    hall: 'chamber',
    price: {
      A: 18,
      B: 14,
      C: 10,
    },
    zones: null,
    more: 'Every child from 3 years needs a seat of their own. Younger children sit on a lap for free.',
    pic: 'puppet',
    alt: 'Two hand-made puppets, a girl and a sheep, on a small wooden stage',
    cancelRule: null,
  },
  {
    id: 'baku-jazz-nights',
    k: 'concert',
    t: 'Baku Jazz Nights: The Caspian Quintet',
    say: 'Two sets of jazz with mugham colours, in a stone cellar with forty tables.',
    v: 'Caravanserai Jazz Cellar',
    where: 'Old City, by the double gates',
    geo: '40.3668,49.8331',
    runs: '2 h 15 min, one break',
    lang: 'Music. The band speaks English',
    age: 'From 16 years',
    doors: 'One hour before',
    cancel: 'Up to 24 hours before the start you can cancel and get all of your money back. After that the ticket can’t be cancelled.',
    ses: [
      ['2027-01-02', '21:00'],
      ['2027-01-07', '21:00'],
      ['2027-01-09', '21:00'],
    ],
    hall: null,
    price: null,
    zones: [
      ['table', 'Seat at a table', 'We seat you together', 55, 36],
      ['bar', 'Stool at the bar', 'Side view of the band', 35, 12],
      ['stand', 'Standing', 'At the back of the room', 25, 40],
    ],
    more: '',
    pic: 'jazz',
    alt: 'A saxophone and a double bass in the warm light of a small club',
    cancelRule: {
      hoursBefore: 24,
      refundPct: 100,
    },
  },
  {
    id: 'the-nutcracker',
    k: 'theatre',
    t: 'The Nutcracker',
    say: 'The winter ballet in two acts, with a full orchestra and real paper snow.',
    v: 'Seaside Opera House',
    where: 'Nizami Street, 10 minutes on foot from Fountain Square',
    geo: '40.3745,49.8456',
    runs: '2 h 10 min, one break',
    lang: 'Ballet, no words',
    age: 'From 5 years',
    doors: '45 minutes before',
    cancel: 'Up to 48 hours before the start you can cancel and get 70% back. After that the ticket can’t be cancelled or changed.',
    ses: [
      ['2027-01-03', '12:00'],
      ['2027-01-03', '18:00'],
    ],
    hall: 'hall',
    price: {
      P: 110,
      A: 75,
      B: 50,
      C: 30,
    },
    zones: null,
    more: '',
    pic: 'ballet',
    alt: 'Dancers in white on a stage in blue light, with paper snow falling',
    cancelRule: {
      hoursBefore: 48,
      refundPct: 70,
    },
  },
  {
    id: 'the-inspector',
    k: 'theatre',
    t: 'The Inspector',
    say: 'Gogol’s comedy about a small town that mistakes a traveller for a state inspector.',
    v: 'Old City Chamber Theatre',
    where: 'Old City, at the top of the hill',
    geo: '40.3661,49.8337',
    runs: '2 h, one break',
    lang: 'In Azerbaijani, with English text above the stage',
    age: 'From 12 years',
    doors: '30 minutes before',
    cancel: 'Up to 48 hours before the start you can cancel and get 70% back. After that the ticket can’t be cancelled or changed.',
    ses: [
      ['2027-01-06', '19:00'],
      ['2027-01-08', '19:00'],
    ],
    hall: 'chamber',
    price: {
      A: 35,
      B: 25,
      C: 18,
    },
    zones: null,
    more: '',
    pic: 'play',
    alt: 'Three actors in long coats on a stage set as an old office',
    cancelRule: {
      hoursBefore: 48,
      refundPct: 70,
    },
  },
  {
    id: 'mugham-and-strings',
    k: 'concert',
    t: 'Mugham and Strings',
    say: 'Tar and kamancha meet a string quartet: old Azerbaijani melodies in new clothes.',
    v: 'Caspian Concert Hall',
    where: 'On the promenade, 15 minutes on foot from the Old City',
    geo: '40.3598,49.8389',
    runs: '1 h 40 min, one break',
    lang: 'Music. A short welcome in English',
    age: 'From 6 years',
    doors: '45 minutes before',
    cancel: 'Up to 48 hours before the start you can cancel and get 70% back. After that the ticket can’t be cancelled or changed.',
    ses: [
      ['2027-01-08', '19:30'],
      ['2027-01-09', '19:30'],
    ],
    hall: 'hall',
    price: {
      P: 140,
      A: 95,
      B: 60,
      C: 40,
    },
    zones: null,
    more: '',
    pic: 'mugham',
    alt: 'Five musicians with string instruments on a stage with a carpet',
    cancelRule: {
      hoursBefore: 48,
      refundPct: 70,
    },
  },
  {
    id: 'winter-lights',
    k: 'concert',
    t: 'Winter Lights on the Boulevard',
    say: 'Four local bands on an open stage by the sea, and the city lit up behind them.',
    v: 'Boulevard Open Stage',
    where: 'On the promenade, by the big wheel',
    geo: '40.3571,49.8367',
    runs: '3 h, come and go as you like',
    lang: 'Music',
    age: 'All ages. Under 16 with an adult',
    doors: 'One hour before',
    cancel: 'Up to 7 days before the start you can cancel and get all of your money back. After that the ticket can’t be cancelled.',
    ses: [['2027-01-09', '20:00']],
    hall: null,
    price: null,
    zones: [
      ['front', 'In front of the stage', 'Standing, nearest the bands', 45, 150],
      ['stand', 'Standing', 'Behind the front rail', 30, 600],
      ['seat', 'Seat on the stand', 'Covered, with a full view', 60, 80],
    ],
    more: 'Outdoors. Dress warm. The concert goes ahead in light rain.',
    pic: 'openair',
    alt: 'A lit stage by the sea at dusk, seen over a crowd in winter coats',
    cancelRule: {
      hoursBefore: 168,
      refundPct: 100,
    },
  },
  {
    id: 'peter-and-the-wolf',
    k: 'kids',
    t: 'Peter and the Wolf',
    say: 'Prokofiev’s story for children, where every animal is an instrument of the orchestra.',
    v: 'Caspian Concert Hall',
    where: 'On the promenade, 15 minutes on foot from the Old City',
    geo: '40.3598,49.8389',
    runs: '50 min, no break',
    lang: 'Told in English and Azerbaijani',
    age: 'From 5 years',
    doors: '30 minutes before',
    cancel: 'This ticket can’t be cancelled or changed.',
    ses: [['2027-01-10', '12:00']],
    hall: 'hall',
    price: {
      P: 40,
      A: 30,
      B: 22,
      C: 15,
    },
    zones: null,
    more: 'Every child needs a seat of their own.',
    pic: 'kids',
    alt: 'An orchestra on stage in daylight, with children in the front rows',
    cancelRule: null,
  },
  {
    id: 'leyli-and-majnun',
    k: 'theatre',
    t: 'Leyli and Majnun',
    say: 'Hajibeyov’s opera of 1908, the first in the East: a love story told in mugham.',
    v: 'Seaside Opera House',
    where: 'Nizami Street, 10 minutes on foot from Fountain Square',
    geo: '40.3745,49.8456',
    runs: '2 h 30 min, one break',
    lang: 'Sung in Azerbaijani, with English text above the stage',
    age: 'From 10 years',
    doors: '45 minutes before',
    cancel: 'Up to 48 hours before the start you can cancel and get 70% back. After that the ticket can’t be cancelled or changed.',
    ses: [
      ['2027-01-10', '18:00'],
      ['2027-01-16', '19:00'],
    ],
    hall: 'hall',
    price: {
      P: 120,
      A: 80,
      B: 50,
      C: 30,
    },
    zones: null,
    more: '',
    pic: 'opera',
    alt: 'Two singers in one light on a wide stage with a night sky behind',
    cancelRule: {
      hoursBefore: 48,
      refundPct: 70,
    },
  },
];

export const HALLS: Record<string, Hall> = {
  hall: {
    parts: [
      { id: 'S', name: 'Stalls', rows: 14, blocks: [6, 10, 6] },
      { id: 'B', name: 'Balcony', rows: 5, blocks: [6, 10, 6] },
    ],
    bands: [
      ['S', 1, 5, [1], 'P'],
      ['S', 1, 5, [0, 2], 'A'],
      ['S', 6, 10, [0, 1, 2], 'A'],
      ['S', 11, 14, [0, 1, 2], 'B'],
      ['B', 1, 2, [0, 1, 2], 'B'],
      ['B', 3, 5, [0, 1, 2], 'C'],
    ],
  },
  chamber: {
    parts: [{ id: 'S', name: 'Stalls', rows: 9, blocks: [4, 8, 4] }],
    bands: [
      ['S', 1, 3, [1], 'A'],
      ['S', 1, 3, [0, 2], 'B'],
      ['S', 4, 6, [0, 1, 2], 'B'],
      ['S', 7, 9, [0, 1, 2], 'C'],
    ],
  },
};

export const BAND: Record<Band, string> = {
  P: 'Best seats',
  A: 'Band 1',
  B: 'Band 2',
  C: 'Band 3',
};

export const EVENT_KINDS: [EventKind, string][] = [
  ['concert', 'Concerts'],
  ['theatre', 'Theatre'],
  ['kids', 'For children'],
];

/** The city of a catalogue entry (ADR 0053). */
export const eventCity = (x: { city?: string }) => x.city ?? DEFAULT_CITY;
