import { RemindInput, remindPartner } from '@/server/admin/actions';
import { adminApi } from '@/server/admin/http';
import { body, json } from '@/server/http';

// Remind a company about an open request (owners and support). Recorded as an event; the company's team gets an email.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await remindPartner(db, staff, id, await body(request, RemindInput))));
}
