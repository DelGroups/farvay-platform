import { adminApi } from '@/server/admin/http';
import { changeNote, NoteInput } from '@/server/admin/content';
import { body, json } from '@/server/http';

// Change a note: a new version, recorded with the person's name (owners and the content team).
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return adminApi(request, { roles: ['owner', 'content'] }, async ({ db, staff }) => json(await changeNote(db, staff, slug, await body(request, NoteInput))));
}
