/** Photos reused from the approved site pages (credits as on the site). Keyed by API ids where one fits. */
export const IMG = {
  baku: require('../../assets/img/baku.webp'),
  flame: require('../../assets/img/flame.webp'),
  map: require('../../assets/img/map.webp'),
  azmap: require('../../assets/img/azmap.webp'),
  maiden: require('../../assets/img/maiden.webp'),
  carpet: require('../../assets/img/carpet.webp'),
  hac: require('../../assets/img/hac.webp'),
  mud: require('../../assets/img/mud.webp'),
  sheki: require('../../assets/img/sheki.webp'),
  gabala: require('../../assets/img/gabala.webp'),
  hotel1: require('../../assets/img/hotel1.webp'),
  hotel2: require('../../assets/img/hotel2.webp'),
  sedan: require('../../assets/img/sedan.webp'),
  suv: require('../../assets/img/suv.webp'),
  van: require('../../assets/img/van.webp'),
} as const;

const BY_ID: Record<string, keyof typeof IMG> = {
  'maiden-tower': 'maiden',
  'carpet-museum': 'carpet',
  'aliyev-center': 'hac',
  'mud-volcanoes': 'mud',
  gobustan: 'mud',
  sheki: 'sheki',
  gabala: 'gabala',
  khinalig: 'gabala',
  ateshgah: 'flame',
};
/** A photo for a place, tour or hotel; falls back to a Baku view. */
export function photoFor(id: string, i = 0): number {
  const k = BY_ID[id];
  if (k) return IMG[k];
  return [IMG.flame, IMG.hotel1, IMG.hotel2, IMG.baku][i % 4]!;
}
