// Reads one sentence ("Airport to Fairmont Baku tomorrow, 9 pm, 3 people") into a request draft. This is the server copy of
// the small reader in the approved Home design, so the site and any AI agent get the same reading from the same words.
// It is Chista's stand-in until the Claude key is set (ADR 0022); it never books, pays or sends anything.

export type Reading = {
  svc?: 'transfer' | 'hotel' | 'ticket';
  people?: number;
  date?: string; // YYYY-MM-DD, Baku time
  end?: string;
  time?: string; // HH:MM
  nights?: number;
  from?: string;
  to?: string;
  what?: string;
  other?: string; // a city outside Azerbaijan: not served yet
  baku: boolean;
};

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six'];
export const OTHER_CITIES = [
  'Istanbul', 'Dubai', 'London', 'Paris', 'Rome', 'Tbilisi', 'Berlin', 'Moscow', 'Cairo', 'Doha', 'Madrid', 'Barcelona',
  'Amsterdam', 'Vienna', 'Athens', 'Tokyo', 'New York', 'Bangkok', 'Delhi', 'Antalya', 'Milan', 'Prague', 'Batumi', 'Almaty',
  'Tashkent', 'Abu Dhabi', 'Riyadh', 'Singapore', 'Turkey', 'Georgia', 'Russia', 'Kazakhstan', 'Uzbekistan',
];

/** Today in Baku as a UTC-midnight Date, so day sums never cross a time-zone edge. */
export function bakuToday(now = new Date()): Date {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' }).format(now);
  return new Date(`${s}T00:00:00Z`);
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export function readRequest(q: string, now = new Date()): Reading {
  const t = ' ' + q.toLowerCase().replace(/[.,;!?]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const today = bakuToday(now);
  const r: Reading = { baku: / (baku|azerbaijan) /.test(t) };
  let m: RegExpMatchArray | null;

  if (/ (ticket|tickets|concert|museum|show|tour|event|zoo|festival|match|opera|theatre|cruise) /.test(t)) r.svc = 'ticket';
  if (
    / (stay|room|rooms|nights?|hostel|apartment) /.test(t) ||
    (/ hotel /.test(t) && !/ (airport|to|from|transfer|taxi|car|driver|ride|pick|pickup) /.test(t.replace(/\d+ to \d+/g, '')))
  )
    r.svc = 'hotel';
  if (!r.svc && / (airport|gyd|transfer|taxi|car|driver|ride|pickup|pick|van|minibus) /.test(t)) r.svc = 'transfer';
  if (!r.svc && / from .+ to | to .+ from /.test(t)) r.svc = 'transfer';

  if ((m = t.match(/ (\d{1,2}|one|two|three|four|five|six) (people|persons?|adults?|passengers?|guests?|pax|of us|tickets) /))) {
    const n = Number(m[1]) || WORDS.indexOf(m[1]!) + 1;
    if (n >= 1 && n <= 50) r.people = n;
  }

  let start: Date | undefined;
  let end: Date | undefined;
  if (/ today | tonight /.test(t)) start = today;
  else if (/ tomorrow /.test(t)) start = plus(today, 1);
  else if (/ weekend /.test(t)) start = plus(today, (6 - today.getUTCDay() + 7) % 7);
  else if ((m = t.match(/ (\d{1,2})(?:st|nd|rd|th)?(?: to (\d{1,2}))?(?: of)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* /))) {
    const mon = MON.indexOf(m[3]!);
    const mk = (n: number) => {
      let d = new Date(Date.UTC(today.getUTCFullYear(), mon, n));
      if (d < today) d = new Date(Date.UTC(today.getUTCFullYear() + 1, mon, n));
      return d.getUTCMonth() === mon ? d : undefined; // 31 Feb is not a day
    };
    if (+m[1]! > 0 && +m[1]! < 32) start = mk(+m[1]!);
    if (m[2]) end = mk(+m[2]);
  } else if ((m = t.match(/ (?:next |on )?(sun|mon|tues?|wed|wednes|thu|thurs|fri|sat|satur)(?:day)? /))) {
    const i = DAYS.findIndex((d) => d.startsWith(m![1]!.slice(0, 3)));
    start = plus(today, (i - today.getUTCDay() + 7) % 7 || 7);
  }

  if ((m = t.match(/ (\d{1,2})(?::(\d\d))? ?(am|pm) /)) || (m = t.match(/ (\d{1,2}):(\d\d) /))) {
    let h = +m[1]!;
    if (m[3] === 'pm' && h < 12) h += 12;
    if (m[3] === 'am' && h === 12) h = 0;
    const min = m[2] ?? '00';
    if (h < 24 && +min < 60) r.time = String(h).padStart(2, '0') + ':' + min;
  }
  if ((m = t.match(/ (\d+) nights? /)) && +m[1]! >= 1 && +m[1]! <= 60) {
    r.nights = +m[1]!;
    if (start) end = plus(start, r.nights);
  }
  if (start) r.date = iso(start);
  if (end && start && end > start) r.end = iso(end);

  if (r.svc === 'transfer') {
    const cut = (s: string) => s.replace(/ (today|tonight|tomorrow|on|at|for|next|this|\d).*$/, '').trim();
    const nm = (s: string) =>
      !s
        ? ''
        : /airport|gyd/.test(s)
          ? 'Baku Airport (GYD)'
          : /^((my|the|a|need|want|book|get) )*(hotel|flat|apartment|place|transfer|taxi|car|ride|driver|van)$/.test(s)
            ? ''
            : s.replace(/^(the|my) /, '').replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
    m = t.match(/ from (.+?) to (.+)$/) || t.match(/^(?: (?:need|want|book|get|a|the|i|car|taxi|transfer|ride|driver|please)(?= ))* (.+?) to (.+)$/);
    if (m) {
      r.from = nm(cut(m[1] + ' '));
      r.to = nm(cut(m[2] + ' '));
    } else if (/airport|gyd/.test(t)) r.from = 'Baku Airport (GYD)';
    if (/ to (the |baku )?airport/.test(t) && r.from === 'Baku Airport (GYD)' && !r.to) r.from = '';
    if (!r.from) delete r.from;
    if (!r.to) delete r.to;
  }
  if (r.svc === 'ticket') {
    m = t.match(/ (maiden tower|palace|heydar aliyev center|fire temple|mud volcanoes|boat|concert|museum|show|tour|event|zoo|festival|match|opera|theatre|cruise) /);
    if (m) r.what = m[1]![0]!.toUpperCase() + m[1]!.slice(1);
  }
  const city = OTHER_CITIES.find((n) => t.includes(' ' + n.toLowerCase() + ' '));
  if (city) r.other = city;
  return r;
}

/** The same request as one plain sentence the Home page's own reader understands. */
export function sentenceOf(r: Reading): string {
  const day = (s: string) => {
    const d = new Date(`${s}T00:00:00Z`);
    return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
  };
  const bits: string[] = [];
  if (r.svc === 'transfer') {
    bits.push('transfer');
    if (r.from && r.to) bits.push(`from ${r.from} to ${r.to}`);
    else if (r.from) bits.push(`from ${r.from}`);
  }
  if (r.svc === 'hotel') bits.push('hotel room');
  if (r.svc === 'ticket') bits.push(r.what ? `${r.what.toLowerCase()} tickets` : 'tickets');
  if (r.date) bits.push(`on ${day(r.date)}`);
  if (r.svc === 'hotel' && r.date && r.end) bits.push(`${Math.round((Date.parse(r.end) - Date.parse(r.date)) / 86_400_000)} nights`);
  if (r.time) bits.push(`at ${r.time}`);
  if (r.people) bits.push(`${r.people} people`);
  if (r.other && !r.baku) bits.push(`in ${r.other}`);
  if (r.baku && !r.svc) bits.push('in Baku');
  return bits.join(' ');
}
