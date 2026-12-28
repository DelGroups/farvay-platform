import { CAPACITY_SAMPLE, LUGGAGE_POINTS, ROADS, TERMS, quotes, type CapacityTable } from '@/lib/transfers';
import { getDb, hasDatabase } from '@/server/db';
import { getSetting } from '@/server/settings';

// Public, read-only. Same numbers as the transfer page, so agents and people see the same price.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const from = url.searchParams.get('from') ?? 'gyd';
  const to = url.searchParams.get('to') ?? 'city-centre';
  const road = ROADS.find((r) => (r.from.id === from && r.to.id === to) || (r.from.id === to && r.to.id === from));
  if (!road) {
    return Response.json(
      {
        error: {
          code: 'road_not_found',
          message: `No fixed price from "${from}" to "${to}" yet. Ask drivers for offers on /baku/transfers.`,
          roads: ROADS.map((r) => ({ from: r.from.id, to: r.to.id })),
        },
      },
      { status: 404 },
    );
  }
  return Response.json(
    {
      road: { id: road.id, from: road.from, to: road.to, km: road.km, minutes: road.minutes },
      terms: TERMS,
      luggagePoints: LUGGAGE_POINTS,
      prices: quotes(road, hasDatabase() ? await getSetting<CapacityTable>(await getDb(), 'transfer.capacity') : CAPACITY_SAMPLE),
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
