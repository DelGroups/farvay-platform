/*
 * The event page's sample programme rolls (dates are days from today in Baku), but the approved page was drawn on its
 * build day. So the list that is in the HTML before any script runs, and the JSON-LD dates, are drawn again for today,
 * with the page's own code (the design's events.js, run as the design's build does). See ADR 0036.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { EVENTS } from './event-data';
import { sessionsOf } from './events';

type List = { kinds: string; dstrip: string; agenda: string };

const dir = path.join(process.cwd(), 'public', 'assets', 'events');
let code: vm.Script | undefined;

const drawn = new Map<string, List>();

/** The first list of the page (kinds, day strip, agenda) as the design draws it on the given day. Kept per Baku date. */
export function drawList(now: Date): List {
  const day = new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
  const had = drawn.get(day);
  if (had) return had;
  const list = draw(now);
  if (drawn.size > 40) drawn.clear();
  drawn.set(day, list);
  return list;
}

function draw(now: Date): List {
  code ??= new vm.Script(
    fs.readFileSync(path.join(dir, 'data.js'), 'utf8') + ';this.EV_DATA=EV_DATA;\n' + fs.readFileSync(path.join(dir, 'events.js'), 'utf8'),
  );
  const t = now.getTime();
  // Date as the design sees it: today is fixed; works with and without `new`.
  const RealDate = Date;
  function FixedDate(this: unknown, ...a: unknown[]) {
    if (!new.target) return new RealDate(t).toString();
    return a.length ? new RealDate(...(a as [string])) : new RealDate(t);
  }
  FixedDate.prototype = RealDate.prototype;
  FixedDate.now = () => t;
  FixedDate.parse = RealDate.parse;
  FixedDate.UTC = RealDate.UTC;
  const ctx = vm.createContext({ module: { exports: {} }, console, Date: FixedDate });
  code.runInContext(ctx, { timeout: 200 }); // our own design files only (never outside input); no endless loops
  const R = (ctx.module as { exports: { kinds: (k: string, d: string) => string; dstrip: (k: string, d: string) => string; agenda: (k: string, d: string) => string } })
    .exports;
  return { kinds: R.kinds('', ''), dstrip: R.dstrip('', ''), agenda: R.agenda('', '') };
}

/** The day the page was built on: its first listed day minus the nearest session's days from today. */
function builtOn(html: string) {
  const first = html.match(/id="day-(\d{4}-\d{2}-\d{2})"/)?.[1];
  if (!first) return null;
  const ahead = Math.min(...EVENTS.flatMap((e) => e.ses.map(([n]) => n)));
  // Noon in Baku on that day, so the design's "today" (Baku date) is the build day.
  return new Date(Date.parse(first) - ahead * 86_400_000 + 8 * 3_600_000);
}

/** The approved page with its list and JSON-LD dates for today. Left as it is if the page is not the one expected. */
export function eventPageForToday(html: string, now: Date) {
  try {
    return forToday(html, now);
  } catch (err) {
    console.error('event page: served without redrawing the dates', err);
    return html;
  }
}

function forToday(html: string, now: Date) {
  const built = builtOn(html);
  if (!built) return html;
  const old = drawList(built);
  const fresh = drawList(now);
  let out = html;
  for (const k of ['kinds', 'dstrip', 'agenda'] as const) {
    if (!out.includes(old[k])) return html; // not the page this was written for: serve it unchanged rather than half changed
    out = out.replace(old[k], () => fresh[k]);
  }
  // JSON-LD: each event's session N gets today's date for session N.
  return out.replace(/("@id":"[^"]*\/([a-z0-9-]+)#s(\d+)"[^{}]*?"startDate":")(\d{4}-\d{2}-\d{2})T(\d\d:\d\d)/g, (all, head: string, id: string, n: string) => {
    const e = EVENTS.find((x) => x.id === id);
    const s = e && sessionsOf(e, now)[Number(n) - 1];
    return s ? `${head}${s[0]}T${s[1]}` : all;
  });
}

/** The page's plain-text twin with today's dates in the table. */
export function eventMarkdownForToday(md: string, now: Date) {
  try {
    return mdForToday(md, now);
  } catch (err) {
    console.error('events.md: served without redrawing the dates', err);
    return md;
  }
}

function mdForToday(md: string, now: Date) {
  return md.replace(/^(\| [^|]+ \|[^\n]*?#event-([a-z0-9-]+) \|)$/gm, (row: string, _all: string, id: string) => {
    const e = EVENTS.find((x) => x.id === id);
    if (!e) return row;
    const cells = row.split(' | ');
    const i = cells.findIndex((c) => /^\d{4}-\d{2}-\d{2} \d\d:\d\d(; \d{4}-\d{2}-\d{2} \d\d:\d\d)*$/.test(c));
    if (i < 0) return row;
    cells[i] = sessionsOf(e, now)
      .map(([d, t]) => `${d} ${t}`)
      .join('; ');
    return cells.join(' | ');
  });
}
