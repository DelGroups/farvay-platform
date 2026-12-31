import { adminApi } from '@/server/admin/http';
import { notes } from '@/server/admin/content';
import { json } from '@/server/http';

// What Chista knows about Baku, newest version of each note (owners and the content team).
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'content'] }, async ({ db }) => json({ notes: await notes(db) }));
}
