/** Sights on the Baku map, with their public coordinates. Ticket ids match /api/v1/tickets. */
export type Sight = { id: string; name: string; lat: number; lng: number; ticket?: string; note: string };
export const SIGHTS: Sight[] = [
  { id: 'maiden-tower', name: 'Maiden Tower', lat: 40.36627, lng: 49.83731, ticket: 'maiden-tower', note: '12th-century tower with a roof view over the bay.' },
  { id: 'shirvanshahs-palace', name: 'Shirvanshahs Palace', lat: 40.36663, lng: 49.83353, ticket: 'shirvanshahs-palace', note: 'Palace of the Shirvan rulers, inside the Old City walls.' },
  { id: 'carpet-museum', name: 'Carpet Museum', lat: 40.36048, lng: 49.83527, ticket: 'carpet-museum', note: 'Azerbaijani carpets in a building shaped like a rolled carpet.' },
  { id: 'aliyev-center', name: 'Heydar Aliyev Center', lat: 40.39585, lng: 49.86786, ticket: 'aliyev-center', note: 'Flowing white building by Zaha Hadid.' },
  { id: 'fountains', name: 'Fountains Square', lat: 40.37165, lng: 49.83714, note: 'The city centre meeting point, shops and cafes.' },
  { id: 'boulevard', name: 'Seafront Boulevard', lat: 40.36658, lng: 49.84411, note: 'The long park along the Caspian shore.' },
  { id: 'flame-towers', name: 'Flame Towers', lat: 40.35954, lng: 49.82627, note: 'Three glass towers, lit as flames at night.' },
];
export const BAKU = { lat: 40.3685, lng: 49.8385 };

/** Walking distance is not a straight line; this gives a rough straight-line km for sorting only. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
