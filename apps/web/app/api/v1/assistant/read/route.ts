import { readText, ReadInput, callerOf } from '@/server/assistant/read';
import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { json, publicApi } from '@/server/http';

// POST {text}: Chista reads one sentence into a request draft (service, places, dates, time, people). No sign-in needed,
// nothing is booked or sent: the draft goes on to /api/v1/transfers/requests, /hotels or /tickets as usual (ADR 0022).
export async function POST(request: Request) {
  return publicApi(async () => {
    const body = ReadInput.parse(await request.json().catch(() => ({})));
    const db = await getDb();
    const user = await currentUser(request);
    return json(await readText(db, body.text, callerOf(request, user?.id)));
  });
}
