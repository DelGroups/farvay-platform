import { getDb } from '@/server/db';
import { notes } from '@/server/admin/content';

// What Ride2Room knows about a city, for travellers and their AI agents (agent-friendly, no sign-in). Only written notes.
export async function GET(request: Request) {
  const city = new URL(request.url).searchParams.get('city') || 'baku';
  const db = await getDb();
  const list = (await notes(db, city.slice(0, 40))).filter((n) => n.body);
  return Response.json({ city, notes: list.map((n) => ({ title: n.title, text: n.body, changedAt: n.changedAt })) }, { headers: { 'cache-control': 'public, max-age=300' } });
}
