import { readerInUse } from '@/server/assistant/read';
import { json } from '@/server/http';

// Which reader answers today: "standin" (our fixed reader) or "claude". The Home page asks once.
export function GET() {
  return json({ reader: readerInUse() });
}
