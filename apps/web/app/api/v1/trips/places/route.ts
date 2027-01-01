import { allRoads, HOTEL_LEVELS, PLACES } from '@/lib/towns';

/**
 * The trip planner's places, roads and hotel kinds, the same ids POST /api/v1/trips takes. Public and the same for
 * everyone (agent-friendly, no sign-in); the app and AI agents read it instead of keeping their own copy.
 */
export function GET() {
  const places = Object.entries(PLACES).map(([id, name]) => ({ id, name, kind: id === 'gyd' ? 'airport' : 'town' }));
  const hotelLevels = Object.entries(HOTEL_LEVELS).map(([id, l]) => ({ id, name: l.name, words: l.words, stars: l.stars }));
  return Response.json({ places, roads: allRoads(), hotelLevels }, { headers: { 'cache-control': 'public, max-age=3600' } });
}
