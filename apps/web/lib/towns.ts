/**
 * Towns of the trip planner (W35, agreed by Del 2026-12-31) and the roads between them: kilometres and minutes from
 * OpenStreetMap routing (OSRM), as on the page. "gyd" is Baku airport. Used to name places in the requests a plan sends
 * and to give the sample companies a fair price for a long road (ADR 0026). Real companies price every road themselves.
 */
export const TOWNS = {
  baku: {
    name: "Baku",
  },
  shamakhi: {
    name: "Shamakhi",
  },
  lahij: {
    name: "Lahij",
  },
  gabala: {
    name: "Gabala",
  },
  sheki: {
    name: "Sheki",
  },
  ganja: {
    name: "Ganja",
  },
  quba: {
    name: "Quba",
  },
  lankaran: {
    name: "Lankaran",
  },
} as const;

export type TownId = keyof typeof TOWNS;
export const PLACES: Record<string, string> = {
  gyd: "Baku airport",
  ...Object.fromEntries(Object.entries(TOWNS).map(([k, v]) => [k, v.name])),
};

const ROADS: Record<string, readonly [km: number, minutes: number]> = {
  "baku-shamakhi": [121, 105],
  "baku-lahij": [172, 170],
  "baku-gabala": [211, 185],
  "baku-sheki": [291, 250],
  "baku-ganja": [349, 290],
  "baku-quba": [169, 150],
  "baku-lankaran": [243, 200],
  "shamakhi-lahij": [51, 65],
  "shamakhi-gabala": [90, 85],
  "shamakhi-sheki": [170, 150],
  "shamakhi-ganja": [228, 190],
  "shamakhi-quba": [249, 210],
  "shamakhi-lankaran": [261, 250],
  "lahij-gabala": [73, 80],
  "lahij-sheki": [153, 145],
  "lahij-ganja": [217, 205],
  "lahij-quba": [300, 275],
  "lahij-lankaran": [312, 315],
  "gabala-sheki": [86, 70],
  "gabala-ganja": [163, 150],
  "gabala-quba": [338, 295],
  "gabala-lankaran": [353, 320],
  "sheki-ganja": [149, 125],
  "sheki-quba": [419, 360],
  "sheki-lankaran": [406, 340],
  "ganja-quba": [476, 400],
  "ganja-lankaran": [403, 345],
  "quba-lankaran": [393, 325],
  "gyd-baku": [24, 30],
  "gyd-shamakhi": [140, 125],
  "gyd-lahij": [191, 190],
  "gyd-gabala": [230, 205],
  "gyd-sheki": [310, 270],
  "gyd-ganja": [368, 310],
  "gyd-quba": [188, 175],
  "gyd-lankaran": [266, 225],
};

/** The road between two planner places (either way round), or null. */
export function townRoad(
  a: string,
  b: string,
): { km: number; minutes: number } | null {
  const r = ROADS[`${a}-${b}`] ?? ROADS[`${b}-${a}`];
  return r ? { km: r[0], minutes: r[1] } : null;
}

const BY_NAME = new Map(Object.entries(PLACES).map(([id, name]) => [name.toLowerCase(), id]));

/** The road between two places named as the planner names them ("Baku airport", "Gabala"), or null. */
export function townRoadByName(from: string, to: string) {
  const a = BY_NAME.get(from.trim().toLowerCase());
  const b = BY_NAME.get(to.trim().toLowerCase());
  return a && b && a !== b ? townRoad(a, b) : null;
}

/** Every road the planner knows, once each (for the public places read). */
export function allRoads(): { from: string; to: string; km: number; minutes: number }[] {
  return Object.entries(ROADS).map(([k, [km, minutes]]) => {
    const [from, to] = k.split('-') as [string, string];
    return { from, to, km, minutes };
  });
}

/** The planner's hotel kinds (W35, the page's own words) and the stars each asks hotels for (ADR 0026). */
export const HOTEL_LEVELS = {
  low: { name: 'Simple', words: 'A clean room with its own bathroom', stars: [1, 2, 3] },
  mid: { name: 'Comfortable', words: 'A good three or four star hotel', stars: [3, 4] },
  top: { name: 'The best in town', words: 'The best hotel we find there', stars: [4, 5] },
} as const;
