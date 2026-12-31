import fs from 'node:fs';
import path from 'node:path';

/**
 * The Baku map for the website (ADR 0029): a guide to the places and the walk between them, drawn on a map. No live
 * navigation and no visitor location. Until the Google Maps key is set, the map is a stand-in drawn from OpenStreetMap
 * data, and the walks come from OSRM on OpenStreetMap; with the key, Google draws the map and its walking routes.
 */
export type MapPlace = {
  id: string;
  n: string;
  g: 'sight' | 'eat' | 'move' | 'need' | 'shop';
  ic: string;
  sub: string;
  hours?: string;
  price?: string;
  need?: string;
  about?: string;
  ph?: string;
  alt?: string;
  real?: number;
  from?: number;
  ticket?: string;
  st?: number;
  lb: number;
  up?: number;
  x: number;
  y: number;
  lat?: number;
  lon?: number;
};
export type MapRoute = { m: number; s: number; p: [number, number][]; st: { t: string; i: number; m: string }[] };
export type MapData = { source: string; me: [number, number]; meAt: [number, number]; near: [number, number]; places: MapPlace[]; routes: Record<string, MapRoute> };

let data: MapData | null = null;
export function bakuMap(): MapData {
  data ??= JSON.parse(fs.readFileSync(path.join(process.cwd(), 'content', 'baku-map.json'), 'utf8')) as MapData;
  return data;
}

export const LAYERS: [MapPlace['g'], string][] = [
  ['sight', 'Sights'],
  ['eat', 'Eat'],
  ['move', 'Metro and bus'],
  ['need', 'Essentials'],
  ['shop', 'Shopping'],
];
/** Where a walk can start. The page never asks where the visitor is. */
export const FROM = { me: 'Fountains Square', metro1: 'Icherisheher metro' } as const;

export const minutes = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;
export const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);

/** A place's facts as the page shows them: opening hours, price and the time it takes. */
export function facts(p: MapPlace): [string, string][] {
  const up = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
  const out: [string, string][] = [];
  if (p.hours) out.push(['Open', up(p.hours.replace(/^Open (today )?/, ''))]);
  if (p.price) out.push(['Price', up(p.price)]);
  if (p.need) out.push(['Time needed', up(p.need.replace(/^(Visit|Stop) about /, 'About '))]);
  return out;
}

/** The main action: tickets where Ride2Room sells them, otherwise a car to the place. */
export function action(p: MapPlace): { href: string; label: string } {
  if (p.ticket) return { href: `/baku/tickets/${p.ticket}`, label: `Get tickets${p.from ? `, from ${p.from} AZN` : ''}` };
  return { href: `/baku/transfers?to=${encodeURIComponent(p.n)}`, label: 'Get a car there' };
}

/** The walk's written steps, with the distance of each part. */
export function steps(p: MapPlace, r: MapRoute, from: keyof typeof FROM) {
  const cum = [0];
  for (let i = 1; i < r.p.length; i++) cum.push(cum[i - 1]! + Math.hypot(r.p[i]![0] - r.p[i - 1]![0], r.p[i]![1] - r.p[i - 1]![1]));
  // Map pixels to metres: the route's own length in metres over its length on the map.
  const k = r.m / (cum[cum.length - 1] || 1);
  return r.st.map((q, j) => ({
    kind: q.m === 'arrive' ? 'arrive' : q.m === 'depart' ? 'walk' : /left/i.test(q.t) ? 'left' : /right/i.test(q.t) ? 'right' : 'straight',
    text: q.m === 'arrive' ? `Arrive at ${p.n}` : q.m === 'depart' ? `Start at ${FROM[from]}` : q.t,
    dist: j ? metres((cum[q.i]! - cum[r.st[j - 1]!.i]!) * k) : '',
  }));
}
